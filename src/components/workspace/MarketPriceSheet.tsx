"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { t } from "@/lib/strings";
import { Button, ErrorText, Input, Label, Sheet, Spinner } from "@/components/ui";
import { postJSON, type WorkspaceData } from "./useWorkspace";

type MandiPrice = {
  state: string;
  district: string;
  market: string;
  variety: string;
  arrival_date: string;
  modal_price: number;
};

const STATES = [
  "Andhra Pradesh", "Assam", "Bihar", "Chhattisgarh", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Odisha", "Punjab", "Rajasthan", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

/** Today's wholesale mandi prices (Agmarknet via data.gov.in), with an option to save them as a fact. */
export function MarketPriceSheet({ ws, onClose }: { ws: WorkspaceData; onClose: () => void }) {
  const guessState = STATES.find((s) => ws.enterprise?.location?.toLowerCase().includes(s.toLowerCase())) ?? "";
  const [commodity, setCommodity] = useState("");
  const [state, setState] = useState(guessState);
  const [prices, setPrices] = useState<MandiPrice[] | null>(null);
  const [wider, setWider] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function check(save = false) {
    setBusy(true);
    setError("");
    try {
      const r = await postJSON<{ prices: MandiPrice[]; wider: boolean; fact: string | null }>(
        `/api/enterprises/${ws.id}/market-prices`,
        { commodity, state: state || undefined, save },
      );
      setPrices(r.prices);
      setWider(r.wider);
      if (save && r.fact) {
        setSaved(true);
        await ws.loadFacts();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get prices.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t.marketPrices}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setSaved(false);
          void check();
        }}
      >
        <div>
          <Label htmlFor="mp-commodity">{t.commodity}</Label>
          <Input id="mp-commodity" value={commodity} onChange={(e) => setCommodity(e.target.value)} placeholder={t.commodityPlaceholder} autoFocus />
        </div>
        <div>
          <Label htmlFor="mp-state">{t.state}</Label>
          <Input id="mp-state" list="mp-states" value={state} onChange={(e) => setState(e.target.value)} />
          <datalist id="mp-states">
            {STATES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <Button type="submit" disabled={busy || commodity.trim().length < 2}>
          {busy ? <Spinner /> : t.checkPrices}
        </Button>
        <ErrorText>{error}</ErrorText>
      </form>

      {prices && (
        <div className="mt-4 flex flex-col gap-2">
          {wider && <p className="text-sm text-muted">{t.pricesWider}</p>}
          {prices.length === 0 ? (
            <p className="text-sm text-muted">{t.noPrices}</p>
          ) : (
            <>
              <p className="text-xs text-muted">{t.perQuintal}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-muted">
                    <tr>
                      <th className="py-1 pr-2">Market</th>
                      <th className="py-1 pr-2">Date</th>
                      <th className="py-1 text-right">₹/quintal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prices.slice(0, 15).map((p, i) => (
                      <tr key={i} className="border-t border-line">
                        <td className="py-1.5 pr-2">
                          {p.market}, {p.district}
                          <span className="block text-xs text-muted">
                            {p.state}
                            {p.variety ? ` · ${p.variety}` : ""}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2 text-xs">{p.arrival_date}</td>
                        <td className="py-1.5 text-right font-medium">
                          {p.modal_price.toLocaleString("en-IN")}
                          <span className="block text-xs font-normal text-muted">₹{(p.modal_price / 100).toFixed(1)}/kg</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {saved ? (
                <p className="flex items-center gap-2 text-sm text-green-400">
                  <Check size={16} /> {t.savedToRecord}
                </p>
              ) : (
                <Button variant="secondary" onClick={() => check(true)} disabled={busy}>
                  {t.saveToRecord}
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
