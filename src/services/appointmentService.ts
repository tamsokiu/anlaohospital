import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import type { Appointment, HospitalUser, PatientGender, StaffRole } from '../types';
import { generateSafeId } from '../utils/format';
import { BLUEPRINT_LIMITS, clampString } from '../utils/validation';
import { createAuditLog } from './auditLogService';

export function mapSpecialtyToDepartment(specialty: string): string {
  const s = (specialty || '').toLowerCase();
  if (s.includes('nội')) return 'Khoa Nội tổng hợp';
  if (s.includes('ngoại')) return 'Khoa Ngoại tổng hợp';
  if (s.includes('nhi')) return 'Khoa Nhi';
  if (s.includes('sản')) return 'Khoa Sản phụ khoa';
  if (s.includes('cổ truyền') || s.includes('phục hồi') || s.includes('phcn')) {
    return 'Khoa Y học cổ truyền - PHCN';
  }
  if (s.includes('tim')) return 'Khoa Tim mạch';
  if (s.includes('cấp cứu') || s.includes('hồi sức')) return 'Khoa Cấp cứu - Hồi sức';
  return 'Khoa Khám bệnh';
}

export function generateAppointmentTicketCode(prefix: 'DK' | 'TN' = 'DK'): string {
  const year = new Date().getFullYear();
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let digits = '';
  for (let i = 0; i < 6; i++) {
    digits += String(bytes[i] % 10);
  }
  return `${prefix}-${year}-${digits}`;
}

function getTimestampMillis(ts: Appointment['createdAt'] | undefined): number {
  if (!ts) return 0;
  if (typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return 0;
}

export interface PublicAppointmentInput {
  fullName: string;
  phone: string;
  dob?: string;
  gender?: PatientGender;
  address?: string;
  specialty: string;
  preferredDate?: string;
  note?: string;
  doctorId?: string;
  doctorName?: string;
}

/**
 * Public unauthenticated booking submission from the Hospital Home Page.
 * Writes strictly validated initial pending appointment document into /appointments/{id},
 * routed to the canonical department (and optional specific doctor in that department).
 */
export async function submitPublicAppointment(
  input: PublicAppointmentInput
): Promise<{ id: string; ticketCode: string; department: string }> {
  const id = generateSafeId('apt');
  const ticketCode = generateAppointmentTicketCode('DK');
  const department = mapSpecialtyToDepartment(input.specialty);
  const path = `appointments/${id}`;
  const cleanDoctorId = clampString((input.doctorId || '').trim(), 128);
  const cleanDoctorName = cleanDoctorId
    ? clampString((input.doctorName || '').trim(), BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
    : '';

  try {
    await setDoc(doc(db, 'appointments', id), {
      id,
      ticketCode,
      source: 'homepage',
      status: 'pending',
      fullName: clampString(input.fullName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      phone: clampString(input.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      dob: clampString(input.dob || '', BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      gender: input.gender || 'Nam',
      address: clampString(input.address || '', BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      specialty: clampString(input.specialty, 120) || 'Khoa Khám bệnh tổng quát',
      department: clampString(department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      preferredDate: clampString(input.preferredDate || '', 20),
      note: clampString(input.note || '', BLUEPRINT_LIMITS.NOTES_MAX),
      receptionNote: '',
      patientId: '',
      patientCode: '',
      receivedBy: '',
      receivedByName: '',
      receivedAt: null,
      forwardedAt: null,
      doctorId: cleanDoctorId && cleanDoctorName ? cleanDoctorId : '',
      doctorName: cleanDoctorId && cleanDoctorName ? cleanDoctorName : '',
      prescriptionId: '',
      prescriptionCode: '',
      completedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { id, ticketCode, department };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Full-hospital appointments subscription (Admin, Receptionist, Manager only).
 */
export function subscribeAppointments(
  onData: (list: Appointment[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'appointments';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as Appointment));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export interface AppointmentSubscriptionScope {
  role: StaffRole | null;
  uid?: string;
  department?: string;
}

/**
 * Role- and department-scoped appointments subscription synchronized with Firestore Security Rules:
 * - Admin / Receptionist / Manager: all hospital appointments.
 * - Doctor: strictly queries `where('department', '==', doctor.department)` (enforced server-side)
 *   and filters out tickets explicitly assigned to another doctor in the same department.
 */
export function subscribeAppointmentsForScope(
  scope: AppointmentSubscriptionScope,
  onData: (list: Appointment[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!scope.role) {
    onData([]);
    return () => {};
  }

  if (scope.role === 'admin' || scope.role === 'receptionist' || scope.role === 'manager') {
    return subscribeAppointments(onData, onError);
  }

  if (scope.role === 'doctor') {
    const dept = (scope.department || '').trim();
    if (!dept || dept === 'Chưa phân khoa') {
      onData([]);
      return () => {};
    }

    const path = 'appointments';
    // Single equality filter requires zero composite index and matches `isDoctorInDepartment(resource.data.department)`
    const q = query(collection(db, path), where('department', '==', dept), limit(250));
    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as Appointment)
          .filter((apt) => !apt.doctorId || apt.doctorId === scope.uid)
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    );
  }

  onData([]);
  return () => {};
}

export async function getAppointmentById(appointmentId: string): Promise<Appointment | null> {
  const path = `appointments/${appointmentId}`;
  try {
    const snap = await getDoc(doc(db, 'appointments', appointmentId));
    return snap.exists() ? (snap.data() as Appointment) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface WalkInAppointmentInput {
  fullName: string;
  phone: string;
  dob: string;
  gender: PatientGender;
  address: string;
  department: string;
  doctorId?: string;
  doctorName?: string;
  note: string;
  receptionNote: string;
  patientId: string;
  patientCode: string;
  forwardImmediately: boolean;
}

export async function createWalkInAppointment(
  actor: HospitalUser,
  input: WalkInAppointmentInput
): Promise<{ id: string; ticketCode: string }> {
  const id = generateSafeId('apt');
  const ticketCode = generateAppointmentTicketCode('TN');
  const path = `appointments/${id}`;
  const status = input.forwardImmediately ? 'sent_to_doctor' : 'checked_in';
  const todayIso = new Date().toISOString().slice(0, 10);
  const cleanDoctorId = clampString((input.doctorId || '').trim(), 128);
  const cleanDoctorName = cleanDoctorId
    ? clampString((input.doctorName || '').trim(), BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
    : '';

  try {
    await setDoc(doc(db, 'appointments', id), {
      id,
      ticketCode,
      source: 'walk_in',
      status,
      fullName: clampString(input.fullName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      phone: clampString(input.phone || 'Chưa cung cấp', BLUEPRINT_LIMITS.PHONE_MAX),
      dob: clampString(input.dob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      gender: input.gender,
      address: clampString(input.address, BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      specialty: clampString(input.department, 120),
      department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      preferredDate: todayIso,
      note: clampString(input.note, BLUEPRINT_LIMITS.NOTES_MAX),
      receptionNote: clampString(input.receptionNote, BLUEPRINT_LIMITS.NOTES_MAX),
      patientId: clampString(input.patientId, 128),
      patientCode: clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX),
      receivedBy: actor.uid,
      receivedByName: clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      receivedAt: serverTimestamp(),
      forwardedAt: input.forwardImmediately ? serverTimestamp() : null,
      doctorId: cleanDoctorId && cleanDoctorName ? cleanDoctorId : '',
      doctorName: cleanDoctorId && cleanDoctorName ? cleanDoctorName : '',
      prescriptionId: '',
      prescriptionCode: '',
      completedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: input.forwardImmediately ? 'WALKIN_FORWARD_DOCTOR' : 'WALKIN_CHECKIN',
      targetType: 'appointment',
      targetId: id,
      details: `Tiếp nhận trực tiếp ${input.fullName} (${input.patientCode}) - Mã ${ticketCode} -> ${input.department}${cleanDoctorName ? ` (BS: ${cleanDoctorName})` : ''}`,
    });

    return { id, ticketCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface ReceptionIntakeUpdateInput {
  fullName: string;
  phone: string;
  dob: string;
  gender: PatientGender;
  address: string;
  department: string;
  doctorId?: string;
  doctorName?: string;
  note: string;
  receptionNote: string;
  patientId: string;
  patientCode: string;
  forwardToDoctor: boolean;
}

export async function processAppointmentIntake(
  actor: HospitalUser,
  appointment: Appointment,
  input: ReceptionIntakeUpdateInput
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const nextStatus = input.forwardToDoctor ? 'sent_to_doctor' : 'checked_in';
  const cleanDoctorId = clampString((input.doctorId || '').trim(), 128);
  const cleanDoctorName = cleanDoctorId
    ? clampString((input.doctorName || '').trim(), BLUEPRINT_LIMITS.DISPLAY_NAME_MAX)
    : '';

  try {
    await updateDoc(doc(db, 'appointments', appointment.id), {
      status: nextStatus,
      fullName: clampString(input.fullName, BLUEPRINT_LIMITS.PATIENT_NAME_MAX),
      phone: clampString(input.phone || appointment.phone, BLUEPRINT_LIMITS.PHONE_MAX),
      dob: clampString(input.dob, BLUEPRINT_LIMITS.PATIENT_DOB_MAX),
      gender: input.gender,
      address: clampString(input.address, BLUEPRINT_LIMITS.PATIENT_ADDRESS_MAX),
      department: clampString(input.department, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
      doctorId: cleanDoctorId && cleanDoctorName ? cleanDoctorId : '',
      doctorName: cleanDoctorId && cleanDoctorName ? cleanDoctorName : '',
      note: clampString(input.note, BLUEPRINT_LIMITS.NOTES_MAX),
      receptionNote: clampString(input.receptionNote, BLUEPRINT_LIMITS.NOTES_MAX),
      patientId: clampString(input.patientId, 128),
      patientCode: clampString(input.patientCode.toUpperCase(), BLUEPRINT_LIMITS.PATIENT_CODE_MAX),
      receivedBy: actor.uid,
      receivedByName: clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      receivedAt: appointment.receivedAt || serverTimestamp(),
      forwardedAt: input.forwardToDoctor ? serverTimestamp() : appointment.forwardedAt || null,
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: input.forwardToDoctor ? 'FORWARD_TO_DOCTOR' : 'CHECKIN_APPOINTMENT',
      targetType: 'appointment',
      targetId: appointment.id,
      details: `${input.forwardToDoctor ? 'Tiếp nhận & chuyển bác sĩ' : 'Tiếp nhận phiếu'} ${appointment.ticketCode} (${input.fullName} - ${input.patientCode}) -> ${input.department}${cleanDoctorName ? ` (BS: ${cleanDoctorName})` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function forwardAppointmentToDoctor(
  actor: HospitalUser,
  appointment: Appointment,
  department?: string,
  receptionNote?: string
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  const targetDept = clampString(
    department || appointment.department || mapSpecialtyToDepartment(appointment.specialty),
    BLUEPRINT_LIMITS.DEPARTMENT_MAX
  );

  try {
    await updateDoc(doc(db, 'appointments', appointment.id), {
      status: 'sent_to_doctor',
      department: targetDept,
      receptionNote: clampString(
        receptionNote !== undefined ? receptionNote : appointment.receptionNote,
        BLUEPRINT_LIMITS.NOTES_MAX
      ),
      receivedBy: appointment.receivedBy || actor.uid,
      receivedByName:
        appointment.receivedByName ||
        clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      receivedAt: appointment.receivedAt || serverTimestamp(),
      forwardedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'FORWARD_TO_DOCTOR',
      targetType: 'appointment',
      targetId: appointment.id,
      details: `Chuyển bệnh nhân ${appointment.fullName} (${appointment.ticketCode}) sang ${targetDept}${appointment.doctorName ? ` (BS: ${appointment.doctorName})` : ''}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelAppointment(
  actor: HospitalUser,
  appointment: Appointment,
  reason: string
): Promise<void> {
  const path = `appointments/${appointment.id}`;
  try {
    await updateDoc(doc(db, 'appointments', appointment.id), {
      status: 'cancelled',
      receptionNote: clampString(reason || 'Đã hủy phiếu đặt lịch', BLUEPRINT_LIMITS.NOTES_MAX),
      receivedBy: appointment.receivedBy || actor.uid,
      receivedByName:
        appointment.receivedByName ||
        clampString(actor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      updatedAt: serverTimestamp(),
    });

    await createAuditLog({
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CANCEL_APPOINTMENT',
      targetType: 'appointment',
      targetId: appointment.id,
      details: `Hủy phiếu ${appointment.ticketCode} (${appointment.fullName}). Lý do: ${reason}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeAppointmentWithPrescription(
  doctor: HospitalUser,
  appointmentId: string,
  prescriptionId: string,
  prescriptionCode: string
): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status: 'completed',
      doctorId: doctor.uid,
      doctorName: clampString(doctor.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
      prescriptionId: clampString(prescriptionId, 128),
      prescriptionCode: clampString(prescriptionCode, BLUEPRINT_LIMITS.RX_CODE_MAX),
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('[AppointmentComplete] Non-fatal completion sync failed:', error);
  }
}
