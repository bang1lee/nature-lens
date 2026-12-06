import { useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import styles from './ToggleButton.module.css';

type ToggleButtonProps = {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  disabled?: boolean;
  label?: string;
  children: ReactNode;
};

export default function ToggleButton({ pressed, onPressedChange, disabled, label, children }: ToggleButtonProps) {
  const descriptionId = useId();
  return (
    <button
      className={styles.toggle}
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      aria-describedby={label ? descriptionId : undefined}
      disabled={disabled}
      onClick={() => onPressedChange(!pressed)}
    >
      <span className={styles.mark} aria-hidden="true">{pressed && <Check size={16} strokeWidth={3} />}</span>
      <span id={label ? descriptionId : undefined}>{children}</span>
    </button>
  );
}
