import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import useSpellChecker from '../../hooks/useSpellChecker';
import { buildSpellHighlightHtml } from '../../utils/spellHighlight';
import './SpellCheckerTextarea.css';

/** Revisión local con subrayado y una sugerencia discreta al pasar el cursor. */
export default function SpellcheckField({
  as: Component = 'textarea',
  value = '',
  onChange,
  className = '',
  spellCheck = true,
  rows = 4,
  ...props
}) {
  const { ready, errors, checkDebounced, suggest, addToUserDict } = useSpellChecker({ enabled: spellCheck });
  const inputRef = useRef(null);
  const overlayRef = useRef(null);
  const hoverCloseTimer = useRef(null);
  const [hoverCard, setHoverCard] = useState(null);
  const [overlayStyle, setOverlayStyle] = useState({});
  const isMultiline = Component === 'textarea';

  useEffect(() => {
    if (ready) checkDebounced(value || '');
  }, [value, ready, checkDebounced]);

  useEffect(() => {
    return () => clearTimeout(hoverCloseTimer.current);
  }, []);

  useLayoutEffect(() => {
    if (!inputRef.current) return;
    const computed = window.getComputedStyle(inputRef.current);
    setOverlayStyle({
      padding: computed.padding,
      fontFamily: computed.fontFamily,
      fontSize: computed.fontSize,
      fontWeight: computed.fontWeight,
      lineHeight: computed.lineHeight,
      letterSpacing: computed.letterSpacing,
      wordSpacing: computed.wordSpacing,
      textAlign: computed.textAlign,
      boxSizing: computed.boxSizing,
    });
  }, [className, isMultiline]);

  const syncScroll = () => {
    if (inputRef.current && overlayRef.current) {
      overlayRef.current.scrollTop = inputRef.current.scrollTop;
      overlayRef.current.scrollLeft = inputRef.current.scrollLeft;
    }
  };

  const showSuggestion = (event) => {
    const mark = event.target.closest('mark.spell-error');
    if (!mark || !overlayRef.current?.contains(mark)) return;
    const word = mark.dataset.word;
    if (!word || !onChange || props.readOnly || props.disabled) return;
    clearTimeout(hoverCloseTimer.current);
    const suggestions = suggest(word);
    if (!suggestions.length) return;
    const rect = mark.getBoundingClientRect();
    const top = rect.bottom + 8 + 92 < window.innerHeight ? rect.bottom + 8 : Math.max(8, rect.top - 92);
    setHoverCard({
      word,
      start: Number(mark.dataset.start),
      end: Number(mark.dataset.end),
      suggestions: suggestions.slice(0, 3),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 250)),
      top,
    });
  };

  const replaceWord = (suggestion) => {
    const next = `${value.slice(0, hoverCard.start)}${suggestion}${value.slice(hoverCard.end)}`;
    onChange({ target: { value: next } });
    setHoverCard(null);
  };

  const inputClassName = [className, spellCheck ? 'spellcheck-native-field' : ''].filter(Boolean).join(' ');
  const field = (
    <Component
      {...props}
      ref={inputRef}
      value={value}
      onChange={onChange}
      rows={isMultiline ? rows : undefined}
      className={inputClassName}
      spellCheck={false}
      lang="es"
      onScroll={syncScroll}
    />
  );

  return (
    <div className={`spell-wrapper${isMultiline ? '' : ' spell-wrapper-input'}`}>
      {spellCheck && (
        <div
          ref={overlayRef}
          className={`spell-highlight${isMultiline ? '' : ' spell-highlight-input'}`}
          aria-hidden="true"
          style={overlayStyle}
          onMouseOver={showSuggestion}
          onMouseLeave={() => { hoverCloseTimer.current = setTimeout(() => setHoverCard(null), 180); }}
          onClick={(event) => {
            const mark = event.target.closest('mark.spell-error');
            if (!mark) return;
            inputRef.current?.focus();
            inputRef.current?.setSelectionRange(Number(mark.dataset.start), Number(mark.dataset.end));
          }}
          dangerouslySetInnerHTML={{ __html: buildSpellHighlightHtml(value, ready ? errors : null, { multiline: isMultiline }) }}
        />
      )}
      {field}
      {hoverCard && (
        <div
          className="spell-suggestion-card"
          style={{ left: hoverCard.left, top: hoverCard.top }}
          onMouseEnter={() => clearTimeout(hoverCloseTimer.current)}
          onMouseLeave={() => { hoverCloseTimer.current = setTimeout(() => setHoverCard(null), 180); }}
        >
          <span className="spell-suggestion-label">Sugerencia para «{hoverCard.word}»</span>
          <div className="spell-suggestion-options">
            {hoverCard.suggestions.map((item) => <button type="button" className="spell-suggestion" key={item} onClick={() => replaceWord(item)}>{item}</button>)}
          </div>
          <button type="button" className="spell-add-dict" onClick={() => { addToUserDict(hoverCard.word); setHoverCard(null); }}>Agregar al diccionario</button>
        </div>
      )}
    </div>
  );
}
