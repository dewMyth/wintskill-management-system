import { useState } from 'react';
import { toast } from 'sonner';
import { FormDialog } from '@/components/FormDialog';
import { IntakePicker } from '@/features/courses/IntakePicker';
import { PlanPicker } from '@/features/fees/PlanPicker';
import type { PaymentPlan } from '@/features/fees/types';
import { errorMessage } from '@/services/api';
import { useEnrollStudentMutation } from './students-api';
import type { StudentDetail } from './types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: StudentDetail;
}

/** Enrolls the student in another intake: new registration number, same login. */
export function EnrollDialog({ open, onOpenChange, student }: Props) {
  const [batchId, setBatchId] = useState('');
  const [plan, setPlan] = useState<PaymentPlan>('FULL');
  const [error, setError] = useState<string>();
  const [enroll, { isLoading }] = useEnrollStudentMutation();

  const close = (next: boolean) => {
    if (!next) {
      setBatchId('');
      setPlan('FULL');
      setError(undefined);
    }
    onOpenChange(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchId) {
      setError('Choose a course intake');
      return;
    }
    const result = await enroll({ id: student.id, batchId, plan });
    if (result.error) {
      setError(errorMessage(result.error));
      return;
    }
    toast.success(`Enrolled as ${result.data.registrationNo}`);
    close(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={close}
      title="Add a course"
      description={`${student.fullName} gets a new registration number and keeps signing in as ${student.username}.`}
      submitLabel="Enroll"
      onSubmit={submit}
      submitting={isLoading}
      error={error}
    >
      <IntakePicker
        id="enroll-batch"
        value={batchId}
        onChange={(v) => {
          setBatchId(v);
          setPlan('FULL');
          setError(undefined);
        }}
        exclude={student.enrollments.map((e) => e.batch.id)}
      />
      {batchId && (
        <PlanPicker batchId={batchId} value={plan} onChange={setPlan} />
      )}
    </FormDialog>
  );
}
