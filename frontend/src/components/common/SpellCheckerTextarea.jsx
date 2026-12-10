import SpellcheckField from './SpellcheckField';

/**
 * Textarea con revisión ortográfica nativa del navegador para evitar
 * sugerencias intrusivas y permitir corregir palabras desde el menú contextual.
 */
export default function SpellCheckerTextarea({
  value = '',
  onChange,
  disabled = false,
  readOnly = false,
  className = '',
  placeholder = '',
  maxLength,
  rows = 4,
  spellCheck = true,
  ...rest
}) {
  return <SpellcheckField as="textarea" value={value} onChange={onChange} disabled={disabled} readOnly={readOnly} className={className} placeholder={placeholder} maxLength={maxLength} rows={rows} spellCheck={spellCheck} {...rest} />;
}
