import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Eye,
  FileDown,
  Plus,
  Printer,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { LoadingSpinner } from '../components/LoadingSpinner';
import {
  MedicineLineCombobox,
  MedicineQuickSearchPanel,
} from '../components/MedicineSearchPicker';
import {
  PrescriptionPrintView,
  type PrescriptionPaperSize,
} from '../components/PrescriptionPrintView';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { useHospitalData } from '../hooks/useHospitalData';
import {
  completeAppointmentWithPrescription,
  subscribeAppointmentsForScope,
} from '../services/appointmentService';
import {
  DEFAULT_HOSPITAL_CONFIG,
  subscribeHospitalConfig,
} from '../services/hospitalConfigService';
import { isValidVNPhone, normalizePhoneVN } from '../services/patientLookupIndexSync';
import { createPatientRecord, subscribePatients } from '../services/patientService';
import {
  createPrescription,
  getPrescriptionWithItems,
  updatePendingPrescription,
} from '../services/prescriptionService';
import {
  HOSPITAL_DEPARTMENTS,
  type Appointment,
  type HospitalConfig,
  type Medicine,
  type Patient,
  type PatientGender,
  type Prescription,
  type PrescriptionItem,
} from '../types';
import {
  formatDateOnly,
  generatePatientCode,
  UNCONFIGURED_FACILITY_CODE,
} from '../utils/format';
import { exportPrescriptionElementToPdf } from '../utils/prescriptionPdf';
import {
  classifyMedicineLegalGroup,
  classifyPrescriptionByMedicines,
  numberToVietnameseWords,
} from '../utils/prescriptionClassification';
import {
  getPatientAgeInMonths,
  isChildUnder72Months,
  validatePatientForm,
  validatePrescriptionForm,
} from '../utils/validation';
import { RouteSelector, inferDefaultRouteForMedicine } from '../components/RouteSelector';

interface DraftLine {
  key: string;
  medicineId: string;
  dosage: string;
  frequency: string;
  route: string;
  timing: string;
  durationDays: string;
  quantity: number;
  note: string;
}

export const CreatePrescriptionPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const { medicines, loading: medsLoading } = useHospitalData();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const appointmentIdParam = searchParams.get('appointmentId');

  const previewSheetRef = useRef<HTMLDivElement>(null);

  const [hospitalConfig, setHospitalConfig] = useState<HospitalConfig>({
    ...DEFAULT_HOSPITAL_CONFIG,
    updatedBy: '',
  });
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [waitingAppointments, setWaitingAppointments] = useState<Appointment[]>([]);
  const [activeAppointment, setActiveAppointment] = useState<Appointment | null>(null);
  const appliedParamAptRef = useRef<string | null>(null);

  const [loadingEdit, setLoadingEdit] = useState(Boolean(editId));
  const [existingItems, setExistingItems] = useState<PrescriptionItem[]>([]);
  const [editCode, setEditCode] = useState('');
  const [editLookupCode, setEditLookupCode] = useState('');

  // Patient clinical fields (Phụ lục I - Thông tư 26/2025/TT-BYT)
  const [patientCode, setPatientCode] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientIdNumber, setPatientIdNumber] = useState('');
  const [patientDob, setPatientDob] = useState('');
  const [patientWeight, setPatientWeight] = useState('');
  const [patientGender, setPatientGender] = useState<PatientGender>('Nam');
  const [patientInsuranceCode, setPatientInsuranceCode] = useState('');
  const [patientAddress, setPatientAddress] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [diagnosis, setDiagnosis] = useState('');

  // Prescriber & advice fields
  const [department, setDepartment] = useState(profile?.department || HOSPITAL_DEPARTMENTS[0]);
  const [dietAdvice, setDietAdvice] = useState('');
  const [lifestyleAdvice, setLifestyleAdvice] = useState('');
  const [followUpAdvice, setFollowUpAdvice] = useState('');
  const [purchaseDeadline, setPurchaseDeadline] = useState(
    'Trong vòng 05 ngày kể từ ngày kê đơn'
  );
  const [notes, setNotes] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  // MOH N/H controlled prescription fields (Phụ lục II & III - TT 26/2025/TT-BYT)
  const [treatmentBatch, setTreatmentBatch] = useState('Đợt 1');
  const [batchDateRange, setBatchDateRange] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverIdNumber, setReceiverIdNumber] = useState('');

  const [lines, setLines] = useState<DraftLine[]>([
    {
      key: 'line_1',
      medicineId: '',
      dosage: '',
      frequency: '',
      route: 'Uống',
      timing: '',
      durationDays: '',
      quantity: 1,
      note: '',
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPaperSize, setPreviewPaperSize] = useState<PrescriptionPaperSize>('a4');
  const [exportingPreviewPdf, setExportingPreviewPdf] = useState(false);

  // New Patient Modal state
  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [savingPatient, setSavingPatient] = useState(false);
  const [npCode, setNpCode] = useState('');
  const [npName, setNpName] = useState('');
  const [npIdNumber, setNpIdNumber] = useState('');
  const [npDob, setNpDob] = useState('');
  const [npWeight, setNpWeight] = useState('');
  const [npGender, setNpGender] = useState<PatientGender>('Nam');
  const [npInsurance, setNpInsurance] = useState('');
  const [npAddress, setNpAddress] = useState('');
  const [npPhone, setNpPhone] = useState('');
  const [npGuardian, setNpGuardian] = useState('');

  useEffect(() => {
    const unsubCfg = subscribeHospitalConfig((cfg) => {
      setHospitalConfig(cfg);
    });
    const unsubPatients = subscribePatients(
      (list) => setPatients(list),
      () => {
        // Non-blocking fallback: doctor can still enter fields directly if directory fails
      }
    );
    const unsubApts = !editId
      ? subscribeAppointmentsForScope(
          {
            role: effectiveRole,
            uid: profile?.uid,
            department: profile?.department,
          },
          (list) => {
            setWaitingAppointments(list.filter((a) => a.status === 'sent_to_doctor'));
          },
          () => {}
        )
      : () => {};
    return () => {
      unsubCfg();
      unsubPatients();
      unsubApts();
    };
  }, [editId, effectiveRole, profile?.uid, profile?.department]);

  const activeMedicines = useMemo(
    () => medicines.filter((m) => m.isActive),
    [medicines]
  );

  const medById = useMemo(() => {
    return new Map(medicines.map((m) => [m.id, m]));
  }, [medicines]);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.idNumber || '').toLowerCase().includes(q)
    );
  }, [patients, patientSearch]);

  const isUnder72Months = useMemo(() => isChildUnder72Months(patientDob), [patientDob]);
  const patientAgeMonths = useMemo(() => getPatientAgeInMonths(patientDob), [patientDob]);

  useEffect(() => {
    if (!editId) return;
    let mounted = true;
    setLoadingEdit(true);
    getPrescriptionWithItems(editId)
      .then((res) => {
        if (!mounted) return;
        if (!res) {
          toast.error('Không tìm thấy đơn thuốc cần sửa');
          navigate('/prescriptions');
          return;
        }
        if (res.prescription.status !== 'pending') {
          toast.warning(
            'Đơn thuốc không thể chỉnh sửa',
            'Chỉ đơn đang ở trạng thái Chờ xử lý mới được chỉnh sửa.'
          );
          navigate(`/prescriptions/${editId}`);
          return;
        }
        const rx = res.prescription;
        setEditCode(rx.code);
        setEditLookupCode(rx.lookupCode);
        setSelectedPatientId(rx.patientId || '');
        setPatientCode(rx.patientCode);
        setPatientName(rx.patientName);
        setPatientIdNumber(rx.patientIdNumber || '');
        setPatientDob(rx.patientDob);
        setPatientWeight(rx.patientWeight || '');
        setPatientGender(rx.patientGender);
        setPatientInsuranceCode(rx.patientInsuranceCode || '');
        setPatientAddress(rx.patientAddress || '');
        setPatientPhone(rx.patientPhone || '');
        setGuardianName(rx.guardianName || '');
        setDiagnosis(rx.diagnosis);
        setDepartment(rx.department);
        setDietAdvice(rx.dietAdvice || '');
        setLifestyleAdvice(rx.lifestyleAdvice || '');
        setFollowUpAdvice(rx.followUpAdvice || '');
        setPurchaseDeadline(rx.purchaseDeadline || '');
        setNotes(rx.notes || '');
        setContactPhone(rx.contactPhone || rx.patientPhone || '');
        setTreatmentBatch(rx.treatmentBatch || 'Đợt 1');
        setBatchDateRange(rx.batchDateRange || '');
        setReceiverName(rx.receiverName || '');
        setReceiverIdNumber(rx.receiverIdNumber || '');
        setExistingItems(res.items);
        setLines(
          res.items.map((it, idx) => ({
            key: `edit_${idx}_${it.id}`,
            medicineId: it.medicineId,
            dosage: it.dosage,
            frequency: it.frequency,
            route: it.route || 'Uống',
            timing: it.timing || '',
            durationDays: it.durationDays || '',
            quantity: it.quantity,
            note: it.note,
          }))
        );
      })
      .catch((err) => {
        toast.error('Lỗi tải dữ liệu đơn', extractFriendlyFirebaseError(err));
      })
      .finally(() => {
        if (mounted) setLoadingEdit(false);
      });
    return () => {
      mounted = false;
    };
  }, [editId, navigate, toast]);

  const applyPatientRecord = (p: Patient) => {
    setSelectedPatientId(p.id);
    setPatientCode(p.patientCode);
    setPatientName(p.fullName);
    setPatientIdNumber(p.idNumber || '');
    setPatientDob(p.dob);
    setPatientWeight(p.weight || '');
    setPatientGender(p.gender);
    setPatientInsuranceCode(p.insuranceCode || '');
    setPatientAddress(p.address || '');
    setPatientPhone(p.phone || '');
    setGuardianName(p.guardianName || '');
    setContactPhone(p.phone || hospitalConfig.facilityPhone || '');
  };

  const applyForwardedAppointment = (apt: Appointment, patientList: Patient[]) => {
    setActiveAppointment(apt);
    const matched = apt.patientId
      ? patientList.find((p) => p.id === apt.patientId)
      : patientList.find((p) => apt.patientCode && p.patientCode === apt.patientCode);

    if (matched) {
      applyPatientRecord(matched);
    } else {
      setSelectedPatientId(apt.patientId || '');
      setPatientCode(apt.patientCode || generatePatientCode());
      setPatientName(apt.fullName);
      setPatientDob(apt.dob || '');
      setPatientGender(apt.gender || 'Nam');
      setPatientAddress(apt.address || '');
      setPatientPhone(apt.phone || '');
      if (apt.phone) setContactPhone(apt.phone);
    }
    if (apt.department && HOSPITAL_DEPARTMENTS.includes(apt.department)) {
      setDepartment(apt.department);
    }
  };

  useEffect(() => {
    if (!appointmentIdParam || editId || appliedParamAptRef.current === appointmentIdParam) return;
    const found = waitingAppointments.find((a) => a.id === appointmentIdParam);
    if (!found) return;
    appliedParamAptRef.current = appointmentIdParam;
    applyForwardedAppointment(found, patients);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentIdParam, editId, waitingAppointments, patients]);

  const openNewPatientModal = () => {
    setNpCode(generatePatientCode());
    setNpName('');
    setNpIdNumber('');
    setNpDob('');
    setNpWeight('');
    setNpGender('Nam');
    setNpInsurance('');
    setNpAddress('');
    setNpPhone('');
    setNpGuardian('');
    setNewPatientOpen(true);
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const msg = validatePatientForm({
      patientCode: npCode,
      fullName: npName,
      dob: npDob,
      gender: npGender,
      address: npAddress,
      weight: npWeight,
      guardianName: npGuardian,
    });
    if (msg) {
      toast.error('Thông tin bệnh nhân chưa hợp lệ', msg);
      return;
    }

    setSavingPatient(true);
    try {
      const created = await createPatientRecord(profile, {
        patientCode: npCode,
        fullName: npName,
        idNumber: npIdNumber,
        dob: npDob,
        gender: npGender,
        weight: npWeight,
        insuranceCode: npInsurance,
        address: npAddress,
        phone: npPhone,
        guardianName: npGuardian,
      });
      applyPatientRecord(created);
      setNewPatientOpen(false);
      toast.success('Đã thêm hồ sơ bệnh nhân mới', `${created.fullName} (${created.patientCode})`);
    } catch (err) {
      toast.error('Không thể tạo hồ sơ bệnh nhân', extractFriendlyFirebaseError(err));
    } finally {
      setSavingPatient(false);
    }
  };

  const totalQuantity = useMemo(
    () => lines.reduce((sum, l) => sum + (Number.isFinite(l.quantity) ? Math.max(0, l.quantity) : 0), 0),
    [lines]
  );

  const selectedMedicineIds = useMemo(
    () => new Set(lines.map((l) => l.medicineId).filter(Boolean)),
    [lines]
  );

  const selectedMedicines = useMemo(
    () =>
      lines
        .map((l) => (l.medicineId ? medById.get(l.medicineId) : undefined))
        .filter((m): m is Medicine => Boolean(m)),
    [lines, medById]
  );

  const autoClassification = useMemo(
    () => classifyPrescriptionByMedicines(selectedMedicines),
    [selectedMedicines]
  );
  const isControlledRx = autoClassification.type === 'N' || autoClassification.type === 'H';

  const quickAddMedicine = (med: Medicine) => {
    const inferredRoute = inferDefaultRouteForMedicine(med);
    setLines((prev) => {
      const emptyIdx = prev.findIndex((l) => !l.medicineId);
      if (emptyIdx >= 0) {
        return prev.map((l, i) =>
          i === emptyIdx
            ? {
                ...l,
                medicineId: med.id,
                route: !l.route.trim() || l.route === 'Uống' ? inferredRoute : l.route,
              }
            : l
        );
      }
      return [
        ...prev,
        {
          key: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          medicineId: med.id,
          dosage: '',
          frequency: '',
          route: inferredRoute,
          timing: '',
          durationDays: '',
          quantity: 1,
          note: '',
        },
      ];
    });
    if (med.stockQuantity <= 0) {
      toast.warning(
        `Đã thêm ${med.name} (Hiện hết tồn kho)`,
        'Vui lòng kiểm tra lại tồn kho hoặc đổi thuốc thay thế.'
      );
    } else {
      toast.success('Đã thêm thuốc vào đơn', `${med.name} (${med.concentration})`);
    }
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        medicineId: '',
        dosage: '',
        frequency: '',
        route: 'Uống',
        timing: '',
        durationDays: '',
        quantity: 1,
        note: '',
      },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 1) {
      toast.warning('Đơn thuốc cần ít nhất 1 dòng thuốc.');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = <K extends keyof DraftLine>(key: string, field: K, value: DraftLine[K]) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        if (field === 'medicineId') {
          const pickedMed = typeof value === 'string' ? medById.get(value) : undefined;
          const nextRoute =
            pickedMed && (!l.route.trim() || l.route === 'Uống')
              ? inferDefaultRouteForMedicine(pickedMed)
              : l.route;
          return { ...l, medicineId: value as string, route: nextRoute };
        }
        return { ...l, [field]: value };
      })
    );
  };

  const buildPreviewData = (): { prescription: Prescription; items: PrescriptionItem[] } => {
    const nowTs = Timestamp.now();
    const facilityPrefix =
      hospitalConfig.facilityCode?.length === 5
        ? hospitalConfig.facilityCode
        : UNCONFIGURED_FACILITY_CODE;

    const previewRx: Prescription = {
      id: editId || 'preview_draft',
      code: editCode || `${facilityPrefix}-XXXXXXX-${autoClassification.type}`,
      lookupCode: editLookupCode || 'XEMTRUOC',
      prescriptionType: autoClassification.type,
      facilityCode: hospitalConfig.facilityCode || '',
      facilityName: hospitalConfig.facilityName,
      facilityAddress: hospitalConfig.facilityAddress,
      facilityPhone: hospitalConfig.facilityPhone,
      patientId: selectedPatientId,
      patientCode: patientCode || 'CHUA_CO_MA',
      patientName: patientName || 'Chưa nhập họ tên',
      patientIdNumber,
      patientDob,
      patientWeight,
      patientGender,
      patientInsuranceCode,
      patientAddress,
      patientPhone,
      guardianName,
      diagnosis,
      doctorId: profile?.uid || '',
      doctorCode: profile?.staffCode || '',
      doctorName: profile?.displayName || '',
      department,
      prescribedAt: nowTs,
      status: 'pending',
      itemCount: lines.length,
      totalQuantity,
      notes,
      dietAdvice,
      lifestyleAdvice,
      followUpAdvice,
      purchaseDeadline,
      contactPhone: contactPhone || patientPhone || hospitalConfig.facilityPhone,
      treatmentBatch: isControlledRx ? treatmentBatch : '',
      batchDateRange: isControlledRx ? batchDateRange : '',
      receiverName: isControlledRx ? receiverName : '',
      receiverIdNumber: isControlledRx ? receiverIdNumber : '',
      acceptedBy: '',
      acceptedByName: '',
      dispensedBy: '',
      dispensedByName: '',
      pharmacistNote: '',
      isDemo: false,
      createdAt: nowTs,
      updatedAt: nowTs,
    };

    const previewItems: PrescriptionItem[] = lines
      .filter((l) => l.medicineId || l.dosage || l.frequency)
      .map((l, idx) => {
        const med = l.medicineId ? medById.get(l.medicineId) : undefined;
        return {
          id: `preview_item_${idx}`,
          prescriptionId: previewRx.id,
          doctorId: profile?.uid || '',
          medicineId: l.medicineId,
          medicineCode: med?.code || '—',
          medicineName: med?.name || 'Chưa chọn thuốc',
          concentration: med?.concentration || '—',
          unit: med?.unit || '',
          dosage: l.dosage,
          frequency: l.frequency,
          route: l.route,
          timing: l.timing,
          durationDays: l.durationDays,
          quantity: l.quantity,
          dispensedQuantity: 0,
          note: l.note,
          isDemo: false,
          createdAt: nowTs,
          updatedAt: nowTs,
        };
      });

    return { prescription: previewRx, items: previewItems };
  };

  const handleOpenPreview = () => {
    setPreviewOpen(true);
  };

  const handleDownloadDraftPdf = async () => {
    if (!previewSheetRef.current) return;
    setExportingPreviewPdf(true);
    try {
      const code = editCode || 'Ban_Xem_Truoc';
      await exportPrescriptionElementToPdf(previewSheetRef.current, code, {
        paperSize: previewPaperSize,
      });
      toast.success(
        'Đã xuất PDF bản xem trước',
        `Khổ giấy ${previewPaperSize.toUpperCase()} — ${autoClassification.meta.appendixLabel}`
      );
    } catch (err) {
      toast.error(
        'Không thể xuất PDF',
        err instanceof Error ? err.message : 'Vui lòng thử lại.'
      );
    } finally {
      setExportingPreviewPdf(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const validationMsg = validatePrescriptionForm({
      prescriptionType: autoClassification.type,
      patientCode,
      patientName,
      patientIdNumber,
      patientDob,
      patientGender,
      patientWeight,
      patientAddress,
      guardianName,
      diagnosis,
      department,
      items: lines.map((l) => ({
        medicineId: l.medicineId,
        dosage: l.dosage,
        frequency: l.frequency,
        route: l.route,
        timing: l.timing,
        durationDays: l.durationDays,
        quantity: l.quantity,
      })),
    });

    if (validationMsg) {
      toast.error('Dữ liệu chưa hợp lệ theo Thông tư 26/2025/TT-BYT', validationMsg);
      return;
    }

    const mappedItems = lines.map((l) => {
      const m = medById.get(l.medicineId)!;
      return {
        medicineId: m.id,
        medicineCode: m.code,
        medicineName: m.name,
        concentration: m.concentration,
        unit: m.unit,
        dosage: l.dosage,
        frequency: l.frequency,
        route: l.route,
        timing: l.timing,
        durationDays: l.durationDays,
        quantity: l.quantity,
        note: l.note,
      };
    });

    setSubmitting(true);
    try {
      if (editId) {
        await updatePendingPrescription(profile, editId, existingItems, {
          prescriptionType: autoClassification.type,
          patientId: selectedPatientId,
          patientCode,
          patientName,
          patientIdNumber,
          patientDob,
          patientWeight,
          patientGender,
          patientInsuranceCode,
          patientAddress,
          patientPhone,
          guardianName,
          diagnosis,
          department,
          notes,
          dietAdvice,
          lifestyleAdvice,
          followUpAdvice,
          purchaseDeadline,
          contactPhone: contactPhone || patientPhone || hospitalConfig.facilityPhone,
          treatmentBatch: isControlledRx ? treatmentBatch : '',
          batchDateRange: isControlledRx ? batchDateRange : '',
          receiverName: isControlledRx ? receiverName : '',
          receiverIdNumber: isControlledRx ? receiverIdNumber : '',
          items: mappedItems,
        });
        toast.success(
          'Đã cập nhật đơn thuốc',
          `Đơn ${editCode} (${autoClassification.meta.officialHeader}) đã được lưu.`
        );
        navigate(`/prescriptions/${editId}`);
      } else {
        const res = await createPrescription(profile, {
          prescriptionType: autoClassification.type,
          patientId: selectedPatientId,
          patientCode,
          patientName,
          patientIdNumber,
          patientDob,
          patientWeight,
          patientGender,
          patientInsuranceCode,
          patientAddress,
          patientPhone,
          guardianName,
          diagnosis,
          department,
          notes,
          dietAdvice,
          lifestyleAdvice,
          followUpAdvice,
          purchaseDeadline,
          contactPhone: contactPhone || patientPhone || hospitalConfig.facilityPhone,
          treatmentBatch: isControlledRx ? treatmentBatch : '',
          batchDateRange: isControlledRx ? batchDateRange : '',
          receiverName: isControlledRx ? receiverName : '',
          receiverIdNumber: isControlledRx ? receiverIdNumber : '',
          items: mappedItems,
        });
        if (activeAppointment) {
          await completeAppointmentWithPrescription(profile, activeAppointment.id, res.id, res.code);
        }
        toast.success(
          `Phát hành ${autoClassification.meta.officialHeader} thành công`,
          `Mã đơn TT 26/2025: ${res.code}`
        );
        navigate(`/prescriptions/${res.id}`);
      }
    } catch (err) {
      toast.error('Không thể lưu đơn thuốc', extractFriendlyFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingEdit || medsLoading) {
    return <LoadingSpinner label="Đang tải biểu mẫu kê đơn và danh mục thuốc..." />;
  }

  const facilityPrefixDisplay =
    hospitalConfig.facilityCode?.length === 5
      ? hospitalConfig.facilityCode
      : UNCONFIGURED_FACILITY_CODE;
  const { prescription: previewRx, items: previewItems } = buildPreviewData();

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Quay lại"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {editId ? `Chỉnh sửa đơn thuốc ${editCode}` : 'Kê đơn thuốc mới'}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Tự động xác định mẫu đơn <strong>C (Phụ lục I)</strong>, <strong>"N" – Gây nghiện (Phụ lục II)</strong> hoặc <strong>"H" – Hướng thần / Tiền chất (Phụ lục III)</strong> theo Thông tư 26/2025/TT-BYT dựa trên thuốc bác sĩ kê.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenPreview}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg whitespace-nowrap shrink-0"
        >
          <Eye className="w-4 h-4" />
          Xem trước đơn thuốc (A4)
        </button>
      </div>

      {/* Forwarded Patients from Reception Desk Banner */}
      {!editId && waitingAppointments.length > 0 && (
        <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 space-y-3 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Stethoscope className="w-4 h-4 text-sky-700 shrink-0" />
              <span className="text-sm font-bold text-slate-900">
                {effectiveRole === 'doctor' && profile?.department
                  ? `Bệnh nhân chờ khám tại ${profile.department} (${waitingAppointments.length})`
                  : `Bệnh nhân đã tiếp nhận đang chờ khám (${waitingAppointments.length})`}
              </span>
            </div>
            <Link
              to="/doctor-queue"
              className="text-xs font-semibold text-sky-700 hover:underline whitespace-nowrap"
            >
              Xem toàn bộ hàng đợi khám →
            </Link>
          </div>

          <div className="flex flex-wrap gap-2">
            {waitingAppointments.slice(0, 8).map((apt) => {
              const isSelected = activeAppointment?.id === apt.id;
              return (
                <button
                  key={apt.id}
                  type="button"
                  onClick={() => applyForwardedAppointment(apt, patients)}
                  className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                    isSelected
                      ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                      : 'bg-white text-slate-700 border-sky-200 hover:border-sky-400'
                  }`}
                >
                  <div className="font-bold">
                    {apt.fullName}{' '}
                    <span className="font-mono-tabular font-normal opacity-85">
                      ({apt.patientCode || apt.ticketCode})
                    </span>
                  </div>
                  <div className={`text-[11px] mt-0.5 ${isSelected ? 'text-sky-100' : 'text-slate-500'}`}>
                    {apt.department}
                    {apt.doctorName ? ` · BS ${apt.doctorName}` : ''}
                  </div>
                </button>
              );
            })}
          </div>

          {activeAppointment && (
            <div className="bg-white border border-sky-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-bold text-sky-900">
                  Đang khám theo phiếu tiếp nhận {activeAppointment.ticketCode} ·{' '}
                  {activeAppointment.fullName}
                </p>
                {activeAppointment.note && (
                  <p className="text-slate-700">
                    <strong>Triệu chứng ban đầu:</strong> {activeAppointment.note}
                  </p>
                )}
                {activeAppointment.receptionNote && (
                  <p className="text-sky-900">
                    <strong>Ghi chú quầy tiếp nhận ({activeAppointment.receivedByName}):</strong>{' '}
                    {activeAppointment.receptionNote}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveAppointment(null)}
                className="text-slate-400 hover:text-slate-700 shrink-0 self-start"
                title="Bỏ liên kết phiếu tiếp nhận"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Facility & Auto-Classification Banner (C / N / H) */}
      <div
        className={`rounded-xl border p-5 space-y-3 no-print transition-colors ${autoClassification.meta.bannerClass}`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                autoClassification.type === 'N'
                  ? 'bg-rose-100 text-rose-700 border-rose-200'
                  : autoClassification.type === 'H'
                    ? 'bg-violet-100 text-violet-700 border-violet-200'
                    : 'bg-white text-sky-700 border-sky-200'
              }`}
            >
              {isControlledRx ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div className="text-xs space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 text-sm">
                  Tự động xác định: {autoClassification.meta.officialHeader}
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded border ${autoClassification.meta.badgeClass}`}
                >
                  {autoClassification.meta.appendixLabel}
                </span>
              </div>
              <p className="text-slate-700 leading-relaxed">{autoClassification.reasonSummary}</p>
              <p className="text-slate-500 flex items-center gap-1.5 flex-wrap">
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {hospitalConfig.facilityName} · {hospitalConfig.facilityAddress}
                  {hospitalConfig.facilityPhone ? ` · ĐT: ${hospitalConfig.facilityPhone}` : ''}
                </span>
              </p>
            </div>
          </div>

          <div className="md:text-right shrink-0 space-y-1">
            <span className="block text-xs text-slate-500">Cấu trúc mã đơn tự động (14 ký tự)</span>
            <span
              className={`font-mono-tabular font-bold text-sm ${autoClassification.meta.accentTextClass}`}
            >
              {editCode || `${facilityPrefixDisplay}-XXXXXXX-${autoClassification.type}`}
            </span>
            {!hospitalConfig.facilityCode && (
              <p className="text-[11px] text-amber-700">
                Chưa cấu hình mã cơ sở KCB (tạm dùng {UNCONFIGURED_FACILITY_CODE}).{' '}
                {effectiveRole === 'admin' && (
                  <Link to="/settings" className="underline font-semibold">
                    Cấu hình ngay
                  </Link>
                )}
              </p>
            )}
          </div>
        </div>

        {autoClassification.hasMixedGroups && autoClassification.mixedWarning && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">Cảnh báo kê lẫn nhóm thuốc pháp lý: </strong>
              {autoClassification.mixedWarning}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 no-print">
        {/* Section A & B */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* A. Thông tin người bệnh */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                A. Thông tin người bệnh (Phụ lục I)
              </h2>
              <button
                type="button"
                onClick={openNewPatientModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Thêm hồ sơ bệnh nhân mới
              </button>
            </div>

            {/* Patient Directory Picker */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="block text-xs font-semibold text-slate-700">
                Chọn nhanh từ danh sách bệnh nhân đã lưu ({patients.length} hồ sơ)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-5 relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Lọc tên, mã BN, CCCD, SĐT..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div className="sm:col-span-7">
                  <select
                    value={selectedPatientId}
                    onChange={(e) => {
                      const found = patients.find((p) => p.id === e.target.value);
                      if (found) {
                        applyPatientRecord(found);
                      } else {
                        setSelectedPatientId('');
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-sky-600"
                  >
                    <option value="">-- Chọn bệnh nhân hoặc nhập thủ công bên dưới --</option>
                    {filteredPatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.patientCode} · {p.fullName} ({formatDateOnly(p.dob)} - {p.gender})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã bệnh nhân <span className="text-rose-600">*</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    required
                    value={patientCode}
                    onChange={(e) => setPatientCode(e.target.value)}
                    placeholder="VD: BN-26060001"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                  {!editId && (
                    <button
                      type="button"
                      onClick={() => setPatientCode(generatePatientCode())}
                      className="px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                      title="Tạo mã bệnh nhân mới"
                    >
                      Cấp mã
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ tên người bệnh <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số ĐDCN / CCCD / Căn cước / Hộ chiếu{' '}
                  {isControlledRx ? (
                    <span className="text-rose-600 font-bold">(Bắt buộc cho Đơn "{autoClassification.type}") *</span>
                  ) : (
                    '(nếu có)'
                  )}
                </label>
                <input
                  type="text"
                  required={isControlledRx}
                  value={patientIdNumber}
                  onChange={(e) => setPatientIdNumber(e.target.value)}
                  placeholder="12 chữ số CCCD hoặc số hộ chiếu"
                  className={`w-full px-3 py-2 text-sm border rounded-lg font-mono-tabular focus:outline-none focus:ring-2 ${
                    isControlledRx && !patientIdNumber.trim()
                      ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-600'
                      : 'border-slate-300 focus:ring-sky-500/20 focus:border-sky-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã số bảo hiểm y tế (nếu có)
                </label>
                <input
                  type="text"
                  value={patientInsuranceCode}
                  onChange={(e) => setPatientInsuranceCode(e.target.value.toUpperCase())}
                  placeholder="VD: DN4310123456789"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular uppercase focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày sinh <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={patientDob}
                  onChange={(e) => setPatientDob(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cân nặng {isUnder72Months && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    required={isUnder72Months}
                    value={patientWeight}
                    onChange={(e) => setPatientWeight(e.target.value)}
                    placeholder="VD: 58 kg"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Giới tính <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={patientGender}
                    onChange={(e) => setPatientGender(e.target.value as PatientGender)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                    <option value="Khác">Khác</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Số điện thoại người bệnh
                </label>
                <input
                  type="tel"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
                {patientPhone.trim() && !isValidVNPhone(normalizePhoneVN(patientPhone)) ? (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Nên nhập đủ 10–11 chữ số (VD: 0912345678) để bệnh nhân có thể tra cứu đơn thuốc trực tuyến.
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Dùng cùng Mã tra cứu / Mã đơn thuốc để bệnh nhân tra cứu trên cổng Tra cứu đơn thuốc.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nơi thường trú / tạm trú / nơi ở hiện tại <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={patientAddress}
                  onChange={(e) => setPatientAddress(e.target.value)}
                  placeholder="Số nhà, thôn/tổ, xã/phường, quận/huyện, tỉnh/TP"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>

            {/* Guardian field for pediatric patients < 72 months */}
            <div
              className={`p-3.5 rounded-lg border ${
                isUnder72Months
                  ? 'bg-amber-50 border-amber-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh{' '}
                <span className="font-normal text-slate-600">
                  (bắt buộc với trẻ dưới 72 tháng tuổi
                  {patientAgeMonths !== null ? ` — hiện tại: ${patientAgeMonths} tháng` : ''})
                </span>
                {isUnder72Months && <span className="text-rose-600"> *</span>}
              </label>
              <input
                type="text"
                required={isUnder72Months}
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder={
                  isUnder72Months
                    ? 'Nhập đầy đủ họ tên cha/mẹ hoặc người giám hộ đưa trẻ đến khám'
                    : 'Chỉ áp dụng cho trẻ dưới 72 tháng tuổi'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chẩn đoán lâm sàng <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="VD: J02.9 - Viêm họng cấp tính"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
              />
            </div>
          </div>

          {/* B. Thông tin người kê đơn & Lời dặn TT 26/2025 */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
              B. Người kê đơn & Phần lời dặn
            </h2>

            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <span className="block text-xs text-slate-500">Bác sĩ/Y sĩ khám bệnh</span>
                  <span className="font-semibold text-slate-900">{profile?.displayName}</span>
                </div>
                <div>
                  <span className="block text-xs text-slate-500">Mã NV · Ngày kê</span>
                  <span className="font-mono-tabular text-xs font-semibold text-slate-900">
                    {profile?.staffCode || '—'} · {formatDateOnly(new Date())}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Khoa / Phòng kê đơn <span className="text-rose-600">*</span>
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                >
                  {HOSPITAL_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  {!HOSPITAL_DEPARTMENTS.includes(department) && (
                    <option value={department}>{department}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chế độ dinh dưỡng
                </label>
                <input
                  type="text"
                  value={dietAdvice}
                  onChange={(e) => setDietAdvice(e.target.value)}
                  placeholder="VD: Ăn thức ăn mềm, hạn chế đồ cay nóng, uống đủ nước"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chế độ sinh hoạt
                </label>
                <input
                  type="text"
                  value={lifestyleAdvice}
                  onChange={(e) => setLifestyleAdvice(e.target.value)}
                  placeholder="VD: Nghỉ ngơi, giữ ấm, tránh làm việc quá sức"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lịch hẹn tái khám (nếu cần)
                </label>
                <input
                  type="text"
                  value={followUpAdvice}
                  onChange={(e) => setFollowUpAdvice(e.target.value)}
                  placeholder="VD: Tái khám sau 05 ngày hoặc khi có dấu hiệu bất thường"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Thời hạn tốt nhất của việc mua thuốc trong đơn (nếu có)
                </label>
                <input
                  type="text"
                  value={purchaseDeadline}
                  onChange={(e) => setPurchaseDeadline(e.target.value)}
                  placeholder="VD: Trong vòng 05 ngày kể từ ngày kê đơn"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại liên hệ (cuối đơn)
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder={patientPhone || hospitalConfig.facilityPhone || '09xx xxx xxx'}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ghi chú thêm của bác sĩ
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Lưu ý khác (nếu có)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Controlled Prescription N/H Supplemental Section */}
        {isControlledRx && (
          <div
            className={`rounded-xl border p-5 space-y-4 ${
              autoClassification.type === 'N'
                ? 'bg-rose-50/60 border-rose-300'
                : 'bg-violet-50/60 border-violet-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/10">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Thông tin kiểm soát đặc biệt — {autoClassification.meta.officialHeader} (
                  {autoClassification.meta.appendixLabel})
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {autoClassification.meta.legalBasis}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Đợt điều trị {autoClassification.type === 'N' && '(VD: Đợt 1, Đợt 2, Đợt 3)'}
                </label>
                <input
                  type="text"
                  value={treatmentBatch}
                  onChange={(e) => setTreatmentBatch(e.target.value)}
                  placeholder="Đợt 1"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Thời gian đợt điều trị
                </label>
                <input
                  type="text"
                  value={batchDateRange}
                  onChange={(e) => setBatchDateRange(e.target.value)}
                  placeholder="VD: Từ 17/12/2026 đến 26/12/2026"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ tên người nhận thuốc (nếu lĩnh thay)
                </label>
                <input
                  type="text"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  placeholder="Để trống nếu người bệnh tự lĩnh"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CCCD / ĐDCN người nhận thuốc
                </label>
                <input
                  type="text"
                  value={receiverIdNumber}
                  onChange={(e) => setReceiverIdNumber(e.target.value)}
                  placeholder="Số CCCD người nhận thuốc"
                  className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                />
              </div>
            </div>
          </div>
        )}

        {/* Section C: Phần thuốc điều trị */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                C. Thuốc điều trị ({autoClassification.meta.appendixLabel})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bác sĩ chọn thuốc từ kho bệnh viện và nhập trực tiếp đầy đủ 7 thông số sử dụng theo quy định.
              </p>
            </div>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Thêm dòng thuốc
            </button>
          </div>

          <MedicineQuickSearchPanel
            medicines={activeMedicines}
            selectedMedicineIds={selectedMedicineIds}
            onQuickAdd={quickAddMedicine}
          />

          <div className="space-y-4">
            {lines.map((line, index) => {
              const selectedMed = line.medicineId ? medById.get(line.medicineId) : undefined;
              const lineLegal = selectedMed ? classifyMedicineLegalGroup(selectedMed) : null;
              return (
                <div
                  key={line.key}
                  className={`p-4 rounded-xl border space-y-3 ${
                    lineLegal?.type === 'N'
                      ? 'border-rose-300 bg-rose-50/35'
                      : lineLegal?.type === 'H'
                        ? 'border-violet-300 bg-violet-50/35'
                        : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-700 font-mono-tabular">
                        Thuốc #{index + 1}
                      </span>
                      {lineLegal?.type === 'N' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-300">
                          {lineLegal.shortTag} · Tự động áp dụng Đơn "N"
                        </span>
                      )}
                      {lineLegal?.type === 'H' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded border bg-violet-50 text-violet-700 border-violet-300">
                          {lineLegal.shortTag} · Tự động áp dụng Đơn "H"
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa dòng
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tên thuốc (tìm theo tên / hoạt chất / công dụng){' '}
                        <span className="text-rose-600">*</span>
                      </label>
                      <MedicineLineCombobox
                        medicines={activeMedicines}
                        value={line.medicineId}
                        onChange={(medicineId) => updateLine(line.key, 'medicineId', medicineId)}
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Nồng độ / Hàm lượng · ĐVT
                      </label>
                      <div className="px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-mono-tabular truncate">
                        {selectedMed
                          ? `${selectedMed.concentration} · ${selectedMed.unit} (${selectedMed.code})`
                          : 'Chưa chọn thuốc'}
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Số lượng / Thể tích <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(line.key, 'quantity', Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                      {isControlledRx && line.quantity > 0 && (
                        <p className="text-[11px] italic text-slate-600 mt-1">
                          Bằng chữ: <strong>{numberToVietnameseWords(line.quantity)}</strong>
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tồn kho hiện tại
                      </label>
                      <div
                        className={`px-3 py-2 text-xs font-mono-tabular font-semibold rounded-lg border ${
                          !selectedMed
                            ? 'bg-slate-100 border-slate-200 text-slate-500'
                            : selectedMed.stockQuantity < line.quantity
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-teal-50 border-teal-200 text-teal-700'
                        }`}
                      >
                        {selectedMed ? `${selectedMed.stockQuantity} ${selectedMed.unit}` : '—'}
                      </div>
                    </div>
                  </div>

                  {selectedMed && (selectedMed.activeIngredient || selectedMed.category || selectedMed.description) && (
                    <div className="text-xs text-sky-900 bg-sky-50/70 border border-sky-100 rounded-lg px-3 py-2 leading-relaxed space-y-0.5">
                      {(selectedMed.activeIngredient || selectedMed.category) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-700">
                          {selectedMed.activeIngredient && (
                            <span>
                              <strong className="text-slate-800">Hoạt chất:</strong>{' '}
                              {selectedMed.activeIngredient}
                            </span>
                          )}
                          {selectedMed.category && (
                            <span>
                              <strong className="text-slate-800">Nhóm thuốc:</strong>{' '}
                              {selectedMed.category}
                            </span>
                          )}
                        </div>
                      )}
                      {selectedMed.description && (
                        <p>
                          <strong className="text-sky-950">Công dụng:</strong>{' '}
                          {selectedMed.description}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Liều dùng mỗi lần <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.dosage}
                        onChange={(e) => updateLine(line.key, 'dosage', e.target.value)}
                        placeholder="VD: 1 viên"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Số lần dùng / ngày <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.frequency}
                        onChange={(e) => updateLine(line.key, 'frequency', e.target.value)}
                        placeholder="VD: 2 lần/ngày"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Đường dùng <span className="text-rose-600">*</span>
                      </label>
                      <RouteSelector
                        value={line.route}
                        onChange={(route) => updateLine(line.key, 'route', route)}
                        placeholder="VD: Uống"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Thời điểm dùng <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.timing}
                        onChange={(e) => updateLine(line.key, 'timing', e.target.value)}
                        placeholder="VD: Sau ăn sáng, tối"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Số ngày sử dụng <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={line.durationDays}
                        onChange={(e) => updateLine(line.key, 'durationDays', e.target.value)}
                        placeholder="VD: 7 ngày"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Ghi chú thuốc
                      </label>
                      <input
                        type="text"
                        value={line.note}
                        onChange={(e) => updateLine(line.key, 'note', e.target.value)}
                        placeholder="Lưu ý thêm"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <div className="text-sm text-slate-600">
              Tổng số loại thuốc: <strong className="font-mono-tabular text-slate-900">{lines.length}</strong>
              <span className="mx-2 text-slate-300">·</span>
              Tổng số lượng kê đơn:{' '}
              <strong className="font-mono-tabular text-sky-700 text-base">{totalQuantity}</strong>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/prescriptions')}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleOpenPreview}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Eye className="w-4 h-4" />
                Xem trước A4
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                {submitting ? 'Đang lưu đơn...' : editId ? 'Lưu thay đổi' : 'Lưu & Phát hành đơn thuốc'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Live Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block print:overflow-visible">
          <div className="bg-slate-100 rounded-2xl max-w-[235mm] w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-300 overflow-hidden print:max-w-none print:max-h-none print:bg-white print:border-none print:shadow-none print:rounded-none print:overflow-visible">
            <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Xem trước {autoClassification.meta.officialHeader} ({autoClassification.meta.appendixLabel})
                </h3>
                <p className="text-xs text-slate-500">
                  Kiểm tra đầy đủ thông tin người bệnh, thuốc điều trị và lời dặn trước khi lưu.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
                  role="group"
                  aria-label="Chọn khổ giấy xem trước"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewPaperSize('a4')}
                    className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors ${
                      previewPaperSize === 'a4'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A4
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPaperSize('a5')}
                    className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors ${
                      previewPaperSize === 'a5'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    A5
                  </button>
                </div>
                <button
                  type="button"
                  disabled={exportingPreviewPdf}
                  onClick={handleDownloadDraftPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg disabled:opacity-60"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {exportingPreviewPdf
                    ? 'Đang xuất PDF...'
                    : `Xuất PDF (${previewPaperSize.toUpperCase()})`}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  In thử
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                  aria-label="Đóng xem trước"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:p-0 print:overflow-visible">
              <PrescriptionPrintView
                ref={previewSheetRef}
                prescription={previewRx}
                items={previewItems}
                paperSize={previewPaperSize}
                isPreview
              />
            </div>
          </div>
        </div>
      )}

      {/* New Patient Modal */}
      {newPatientOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Thêm hồ sơ người bệnh mới</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lưu vào danh mục người bệnh bệnh viện để dùng cho các lần khám sau.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewPatientOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePatient} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã bệnh nhân <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={npCode}
                    onChange={(e) => setNpCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ và tên <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={npName}
                    onChange={(e) => setNpName(e.target.value)}
                    placeholder="Nguyễn Thị B"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ngày sinh <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={npDob}
                    onChange={(e) => setNpDob(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Giới tính <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={npGender}
                      onChange={(e) => setNpGender(e.target.value as PatientGender)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Nam">Nam</option>
                      <option value="Nữ">Nữ</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cân nặng {isChildUnder72Months(npDob) && <span className="text-rose-600">*</span>}
                    </label>
                    <input
                      type="text"
                      required={isChildUnder72Months(npDob)}
                      value={npWeight}
                      onChange={(e) => setNpWeight(e.target.value)}
                      placeholder="VD: 55 kg"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số ĐDCN / CCCD / Hộ chiếu
                  </label>
                  <input
                    type="text"
                    value={npIdNumber}
                    onChange={(e) => setNpIdNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã số BHYT
                  </label>
                  <input
                    type="text"
                    value={npInsurance}
                    onChange={(e) => setNpInsurance(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={npPhone}
                    onChange={(e) => setNpPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Người đưa trẻ đến khám (&lt; 72 tháng){' '}
                    {isChildUnder72Months(npDob) && <span className="text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    required={isChildUnder72Months(npDob)}
                    value={npGuardian}
                    onChange={(e) => setNpGuardian(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nơi thường trú / tạm trú / nơi ở hiện tại <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={npAddress}
                  onChange={(e) => setNpAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setNewPatientOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingPatient}
                  className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {savingPatient ? 'Đang lưu...' : 'Lưu & Chọn bệnh nhân'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
