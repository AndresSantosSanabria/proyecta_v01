import SpellcheckField from '../SpellcheckField';
import './SpellCheckInput.css';

/** Campo con subrayado ortográfico y sugerencias en el menú contextual. */
export const SpellCheckInput = (props) => (
  <div className="spellcheck-container">
    <SpellcheckField as={props.as || 'input'} {...props} className={['spellcheck-field', props.className || ''].filter(Boolean).join(' ')} />
  </div>
);
