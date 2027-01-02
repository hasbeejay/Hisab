"use client";
import { ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";

type Money = (value: number) => string;
type Sign = (value: number) => string;

function Metric({
  positive,
  value,
  title,
  hidden,
  money,
  count,
}: {
  positive: boolean;
  value: number;
  title: string;
  hidden: boolean;
  money: Money;
  count?: number;
}) {
  return (
    <section className={positive ? "metric incoming" : "metric outgoing"}>
      <div>
        <i className={positive ? "up" : "down"}>
          {positive ? <ArrowDownLeft /> : <ArrowUpRight />}
        </i>
        {title}
      </div>
      <svg
        className="ribbons"
        aria-hidden="true"
        viewBox="0 0 180 64"
        preserveAspectRatio="none"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d={`M-5 ${12 + i * 6} C62 ${99 - i * 3} 100 ${-25 + i * 6} 186 ${18 + i * 5}`}
          />
        ))}
      </svg>
      <strong
        key={hidden ? "hidden" : value}
        className={positive ? "green" : "red"}
      >
        {hidden ? "••••" : money(value)}
      </strong>
      {count !== undefined && (
        <small>
          {count} {count === 1 ? "contact" : "contacts"}
        </small>
      )}
    </section>
  );
}

export function Summary({
  contact,
  youOwe,
  theyOwe,
  owe,
  due,
  toSend,
  net,
  hidden,
  money,
  sign,
  onCenterAction,
  payableCount,
  receivableCount,
}: {
  contact?: { id: string; name: string };
  youOwe: number;
  theyOwe: number;
  owe: number;
  due: number;
  toSend: number;
  net: number;
  hidden: boolean;
  money: Money;
  sign: Sign;
  onCenterAction: () => void;
  payableCount: number;
  receivableCount: number;
}) {
  return (
    <div className={contact ? "summary bilateral" : "summary overview-cards"}>
      <Metric
        positive={false}
        value={contact ? youOwe : owe}
        title="You owe"
        hidden={hidden}
        money={money}
        count={contact ? undefined : payableCount}
      />
      {contact && (
        <section className="difference">
          {!!net && (
            <button
              className="card-action"
              aria-label={net > 0 ? "Request money" : "Record payment"}
              onClick={onCenterAction}
            />
          )}
          <div>
            <Scale size={18} />
            {toSend > 0 ? "You pay" : toSend < 0 ? "You request" : "Settled"}
          </div>
          <strong className={sign(net)}>
            {hidden ? "••••" : money(toSend)}
          </strong>
          <small>
            {toSend
              ? toSend > 0
                ? "Record paid"
                : "Send request"
              : "All clear"}
          </small>
        </section>
      )}
      <Metric
        positive
        value={contact ? theyOwe : due}
        title={contact ? "They owe" : "Owed to you"}
        hidden={hidden}
        money={money}
        count={contact ? undefined : receivableCount}
      />
    </div>
  );
}
