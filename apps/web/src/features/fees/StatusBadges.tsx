import { Badge } from '@/components/ui/badge';
import {
  accountStatusLabels,
  installmentStatusLabels,
  type AccountStatus,
  type InstallmentStatus,
} from './types';

const accountVariant: Record<
  AccountStatus,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  PAID: 'secondary',
  OVERDUE: 'destructive',
  DUE_SOON: 'default',
  ON_TRACK: 'outline',
  NO_PLAN: 'outline',
};

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  return (
    <Badge variant={accountVariant[status]}>
      {accountStatusLabels[status]}
    </Badge>
  );
}

const installmentVariant: Record<
  InstallmentStatus,
  'secondary' | 'destructive' | 'outline' | 'default'
> = {
  PAID: 'secondary',
  PARTLY_PAID: 'default',
  DUE: 'outline',
  OVERDUE: 'destructive',
};

export function InstallmentStatusBadge({
  status,
}: {
  status: InstallmentStatus;
}) {
  return (
    <Badge variant={installmentVariant[status]}>
      {installmentStatusLabels[status]}
    </Badge>
  );
}
