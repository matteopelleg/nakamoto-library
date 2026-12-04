import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/page";

const LIGHTNING = "nakamotolibrary@cluborange.org";
const ONCHAIN = "bc1pzytdk4quh92xjmdfmkh0mmcpmmndn256kdyvkp5xyfvcj82m0r0sgzdy54";

export const Route = createFileRoute("/donate")({
  head: () => ({
    meta: [
      { title: "Donate — The Nakamoto Library" },
      {
        name: "description",
        content: "Support the Nakamoto Library with bitcoin.",
      },
    ],
  }),
  component: DonatePage,
});

function DonatePage() {
  useEffect(() => {
    document.title = "Donate — The Nakamoto Library";
  }, []);

  return (
    <Page title="Donate">
      <p>The Nakamoto Library accepts bitcoin.</p>
      <Address label="Lightning" value={LIGHTNING} />
      <Address label="On-chain" value={ONCHAIN} />
    </Page>
  );
}

function Address({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div>
      <p className="text-[14px] text-muted">{label}</p>
      <p className="mt-2 break-all">{value}</p>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="page-link mt-2 inline-block text-[14px]"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
