import { useRef, useState, type ReactNode } from "react";
import { Trash2, CheckCheck, MoreHorizontal } from "lucide-react";
export function Swipe({
  children,
  disabled,
  archived,
  deletable,
  onAction,
}: {
  children: ReactNode;
  disabled: boolean;
  archived: boolean;
  deletable: boolean;
  onAction: (remove: boolean) => void;
}) {
  const [offset, move] = useState(0),
    [menu, toggle] = useState(false);
  const start = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const swallow = useRef(false);
  return (
    <div className="swipe" data-archived={archived}>
      {offset !== 0 && (
        <div
          aria-hidden="true"
          className={offset > 0 ? "swipe-bg discard" : "swipe-bg paid"}
        >
          {offset > 0 ? (
            <>
              <Trash2 size={18} /> Delete
            </>
          ) : (
            <>
              Paid <CheckCheck size={18} />
            </>
          )}
        </div>
      )}
      <div
        className="row activity-row"
        style={{
          transform: offset ? "translateX(" + offset + "px)" : undefined,
          transition: offset ? "none" : "transform .23s ease-out",
        }}
        onPointerDown={(e) => {
          swallow.current = false;
          if (archived || disabled || !e.isPrimary || e.button !== 0) return;
          start.current = { x: e.clientX, y: e.clientY, active: false };
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s || !e.isPrimary) return;
          const x = e.clientX - s.x,
            y = e.clientY - s.y;
          if (!s.active) {
            if (Math.abs(y) > Math.abs(x) && Math.abs(y) > 6) {
              start.current = null;
              return;
            }
            if (Math.abs(x) < 10) return;
            s.active = true;
            swallow.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          move(Math.min(deletable ? 130 : 0, Math.max(-130, x)));
        }}
        onPointerCancel={() => {
          start.current = null;
          move(0);
        }}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          move(0);
          if (!s?.active) return;
          const x = e.clientX - s.x;
          if (x < -85 || (x > 85 && deletable)) onAction(x > 0);
        }}
        onClickCapture={(e) => {
          if (swallow.current && e.detail) {
            e.preventDefault();
            e.stopPropagation();
            swallow.current = false;
          }
        }}
      >
        {children}
        {!archived && (
          <button
            className="more"
            aria-label="Transaction actions"
            disabled={disabled}
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            <MoreHorizontal />
          </button>
        )}
      </div>
      {menu && !archived && (
        <div className="row-actions">
          <button
            disabled={disabled}
            onClick={() => {
              toggle(false);
              onAction(false);
            }}
          >
            <CheckCheck />
            Paid &amp; archive
          </button>
          {deletable && (
            <button
              disabled={disabled}
              className="red"
              onClick={() => {
                toggle(false);
                onAction(true);
              }}
            >
              <Trash2 />
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}
