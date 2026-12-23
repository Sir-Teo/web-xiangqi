import './PieceStylePicker.css';
import { pieceCorner, pieceLabel, PIECE_STYLES, type PieceStyle } from '../utils/pieceStyle';
import { useI18n } from '../i18n/react';
import '../i18n/messages/en/dialogs';

/** The three ways to mark a piece, each shown on a small piece rather than described. */
export function PieceStylePicker({ value, onChange, label, id = 'piece-style' }: { value: PieceStyle; onChange: (style: PieceStyle) => void; label: string; id?: string }) {
  const { t } = useI18n();
  return (
    <div className="piece-style-picker" role="group" aria-label={label}>
      {PIECE_STYLES.map(style => (
        <button key={style} type="button" className={`pill-btn${value === style ? ' pill-btn-active' : ''}`} aria-pressed={value === style}
          title={t(`dlg.pieceStyle.${style}`)} data-testid={`${id}-${style}`} onClick={() => onChange(style)}>
          <span className="piece-style-sample" data-style={style} data-letter={pieceCorner('K', style)} aria-hidden="true">{pieceLabel('K', style)}</span>
          {t(`dlg.pieceStyleName.${style}`)}
        </button>
      ))}
    </div>
  );
}
