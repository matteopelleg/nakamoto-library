import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/page";
import { checkPlaqueBid, placePlaqueBid, readPlaque } from "@/lib/plaque";

export const Route = createFileRoute("/auction")({
  head: () => ({
    meta: [
      { title: "Auction — The Nakamoto Library" },
      {
        name: "description",
        content: "Bid sats to put a name on a plaque at the Nakamoto Library.",
      },
    ],
  }),
  component: AuctionPage,
});

type Leader = { name: string; sats: number } | null;
type Pending = { id: string; invoice: string; name: string; sats: number };

function satsLabel(n: number) {
  return `${n.toLocaleString("en-US")} sats`;
}

function AuctionPage() {
  const [leader, setLeader] = useState<Leader>(null);
  const [minimum, setMinimum] = useState(21_000);
  const [name, setName] = useState("");
  const [sats, setSats] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "waiting" | "held" | "outbid">("idle");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const faceRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLParagraphElement>(null);
  const plateName = name.trim() || (leader ? leader.name : "Satoshi Nakamoto");

  useEffect(() => {
    document.title = "Auction — The Nakamoto Library";
  }, []);

  useLayoutEffect(() => {
    const face = faceRef.current;
    const plate = nameRef.current;
    if (!face || !plate) return;

    const fit = () => {
      const mark = face.querySelector(".plaque-mark");
      const maxW = face.clientWidth;
      const maxH = face.clientHeight - (mark instanceof HTMLElement ? mark.offsetHeight + 12 : 0);
      if (maxW <= 0 || maxH <= 0) return;
      let lo = 8;
      let hi = 34;
      let best = 8;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        plate.style.fontSize = `${mid}px`;
        if (plate.scrollWidth <= maxW + 1 && plate.scrollHeight <= maxH + 1) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      plate.style.fontSize = `${best}px`;
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(face);
    return () => observer.disconnect();
  }, [plateName]);

  useEffect(() => {
    let stop = false;
    void readPlaque()
      .then((plaque) => {
        if (stop) return;
        setLeader(plaque.leader);
        setMinimum(plaque.minimum);
      })
      .catch(() => {
        if (!stop) setError("Could not load the auction.");
      });
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (!pending || status !== "waiting") return;
    let stop = false;
    const tick = async () => {
      try {
        const result = await checkPlaqueBid({ data: { id: pending.id } });
        if (stop) return;
        setLeader(result.leader);
        setMinimum(result.minimum);
        if (!result.settled) return;
        setStatus(result.holding ? "held" : "outbid");
      } catch {
        if (!stop) setError("Could not check the payment.");
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [pending, status]);

  const amount = Number(sats.replace(/,/g, ""));
  const valid = name.trim().length > 0 && name.trim().length <= 40 && Number.isInteger(amount) && amount >= minimum;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid || status === "sending") return;
    setStatus("sending");
    setError("");
    try {
      const bid = await placePlaqueBid({ data: { name: name.trim(), sats: amount } });
      setPending(bid);
      setStatus("waiting");
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Could not place the bid.");
    }
  }

  return (
    <Page title="Auction">
      <p>
        The highest bid puts a name on this plaque. It will hang in the physical library.
      </p>
      <p>
        The opening bid is 21,000 sats. A new bid has to be higher. The name changes when a higher payment settles.
      </p>
      <div className="plaque">
        <span className="plaque-screw" />
        <span className="plaque-screw" />
        <span className="plaque-screw" />
        <span className="plaque-screw" />
        <div className="plaque-face" ref={faceRef}>
          <p className="plaque-name" ref={nameRef}>
            {plateName.split(" ").map((line, index) => (
              <span key={`${line}-${index}`}>{line}</span>
            ))}
          </p>
        </div>
      </div>
      {status === "held" ? <p>The name is on the plaque.</p> : null}
      {status === "outbid" ? <p>The payment settled, but a higher bid came in first.</p> : null}
      {pending && status === "waiting" ? (
        <div>
          <p>
            Pay {satsLabel(pending.sats)} for {pending.name}. The name goes on the plaque when the payment settles, if it is still the highest bid.
          </p>
          <p className="mt-4 break-all text-[14px] text-muted">{pending.invoice}</p>
          <p className="mt-2">
            <button
              type="button"
              className="page-link"
              onClick={() => {
                void navigator.clipboard.writeText(pending.invoice).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                });
              }}
            >
              {copied ? "Copied" : "Copy invoice"}
            </button>
            <span className="mx-2 text-line">·</span>
            <a className="page-link" href={`lightning:${pending.invoice}`}>
              Open wallet
            </a>
          </p>
          <p className="mt-4 text-[14px] text-muted">Waiting for the payment.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit}>
          <label className="block">
            <span className="text-[14px] text-muted">Name</span>
            <input
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
              className="mt-2 h-11 w-full border-b border-line bg-transparent text-[16px] text-paper outline-none"
            />
          </label>
          <label className="mt-6 block">
            <span className="text-[14px] text-muted">Sats</span>
            <input
              inputMode="numeric"
              value={sats}
              placeholder={minimum.toLocaleString("en-US")}
              onChange={(event) => setSats(event.target.value.replace(/[^\d,]/g, ""))}
              className="mt-2 h-11 w-full border-b border-line bg-transparent text-[16px] text-paper outline-none placeholder:text-muted"
            />
          </label>
          <button
            type="submit"
            disabled={!valid || status === "sending"}
            className="mt-6 text-[16px] text-paper disabled:text-muted"
          >
            {status === "sending" ? "Sending" : "Bid"}
          </button>
        </form>
      )}
      {error ? <p className="text-[14px] text-muted">{error}</p> : null}
    </Page>
  );
}
