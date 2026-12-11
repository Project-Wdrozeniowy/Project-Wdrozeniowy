import { PERIOD_SWITCH_LABEL } from '@/pages/dashboard/config/dashboard.const';
import {
  ANALYTICS_PERIODS,
  ANALYTICS_PERIOD_LABELS,
  type AnalyticsPeriod,
} from '@/shared/api/analytics/analytics.const';
import ChoiceSwitch from '@/shared/ui/ChoiceSwitch';

const options = ANALYTICS_PERIODS.map((id) => ({ id, label: ANALYTICS_PERIOD_LABELS[id] }));

interface PeriodSwitchProps {
  value: AnalyticsPeriod;
  onChange: (period: AnalyticsPeriod) => void;
}

export default function PeriodSwitch({ value, onChange }: PeriodSwitchProps) {
  return (
    <ChoiceSwitch
      legend={PERIOD_SWITCH_LABEL}
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}
