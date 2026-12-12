import { useLocalSearchParams } from 'expo-router';
import { EarningsPage } from '../features/payroll/Earnings';

export default function Page() {
  const { employee } = useLocalSearchParams<{ employee?: string }>();
  return <EarningsPage kind="incentive" initialEmployee={employee} />;
}
