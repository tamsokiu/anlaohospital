import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { extractFriendlyFirebaseError } from '../firebase/errors';
import { subscribeMedicines } from '../services/medicineService';
import { subscribeDispenses, subscribePrescriptions } from '../services/prescriptionService';
import { isApprovedActiveUser, type Dispense, type Medicine, type Prescription } from '../types';

export function useHospitalData() {
  const { authReady, accountState, profile, serverVerified } = useAuth();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [dispenses, setDispenses] = useState<Dispense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const uid = profile?.uid ?? null;
  const role = profile?.role ?? null;
  const approvedActive = serverVerified && accountState === 'active' && isApprovedActiveUser(profile);

  useEffect(() => {
    if (!authReady || !approvedActive || !uid || !role || role === 'pending') {
      setMedicines([]);
      setPrescriptions([]);
      setDispenses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    let loadedFlags = { meds: false, rxs: false, disps: false };

    const checkDone = () => {
      if (loadedFlags.meds && loadedFlags.rxs && loadedFlags.disps) {
        setLoading(false);
      }
    };

    const unsubMeds = subscribeMedicines(
      (data) => {
        setMedicines(data);
        loadedFlags.meds = true;
        checkDone();
      },
      (err) => {
        setError(extractFriendlyFirebaseError(err));
        loadedFlags.meds = true;
        checkDone();
      }
    );

    const canReadPrescriptions = role !== 'receptionist';

    const unsubRxs = canReadPrescriptions
      ? subscribePrescriptions(
          role,
          uid,
          (data) => {
            setPrescriptions(data);
            loadedFlags.rxs = true;
            checkDone();
          },
          (err) => {
            setError(extractFriendlyFirebaseError(err));
            loadedFlags.rxs = true;
            checkDone();
          }
        )
      : (() => {
          setPrescriptions([]);
          loadedFlags.rxs = true;
          checkDone();
          return () => {};
        })();

    const unsubDisps = canReadPrescriptions
      ? subscribeDispenses(
          role,
          uid,
          (data) => {
            setDispenses(data);
            loadedFlags.disps = true;
            checkDone();
          },
          (err) => {
            setError(extractFriendlyFirebaseError(err));
            loadedFlags.disps = true;
            checkDone();
          }
        )
      : (() => {
          setDispenses([]);
          loadedFlags.disps = true;
          checkDone();
          return () => {};
        })();

    return () => {
      unsubMeds();
      unsubRxs();
      unsubDisps();
    };
  }, [authReady, approvedActive, uid, role]);

  return { medicines, prescriptions, dispenses, loading, error };
}
