import SpellcheckField from './SpellcheckField';

/** Campo con revisión ortográfica nativa y sugerencias desde el menú contextual. */
export default function SpellCheckerInput({
  value = '',
  onChange,
  disabled = false,
  readOnly = false,
  className = '',
  placeholder = '',
  maxLength,
  type = 'text',
  spellCheck = true,
  ...rest
}) {
  return <SpellcheckField as="input" type={type} className={className} value={value} onChange={onChange} disabled={disabled} readOnly={readOnly} placeholder={placeholder} maxLength={maxLength} spellCheck={spellCheck} {...rest} />;
}
