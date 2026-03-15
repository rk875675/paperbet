import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import { supabase } from "../lib/supabase";
import { api, ApiError } from "../lib/api";

type Wallet = {
  balance: number;
  mode: "ranked" | "yolo";
  last_daily_claim: string | null;
  ad_credits_today: number;
};

type Portfolio = { id: string; name: string; archived: boolean };

type AppState = {
  ready: boolean;
  userId: string | null;
  wallet: Wallet | null;
  portfolios: Portfolio[];
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  refreshWallet: () => Promise<void>;
  refreshPortfolios: () => Promise<void>;
  setWallet: (w: Wallet) => void;
};

const Ctx = createContext<AppState>({
  ready: false,
  userId: null,
  wallet: null,
  portfolios: [],
  demoMode: false,
  setDemoMode: () => {},
  refreshWallet: async () => {},
  refreshPortfolios: async () => {},
  setWallet: () => {},
});

export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const refundingRef = useRef(false);

  const bootstrap = useCallback(async (retried = false) => {
    try {
      let session = (await supabase.auth.getSession()).data.session;

      if (!session) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
        session = data.session;
      }

      if (!session) throw new Error("Failed to create session");
      setUserId(session.user.id);

      const res = await api<{ wallet: Wallet; portfolios: Portfolio[] }>(
        "bootstrap",
        { method: "POST", body: {} },
      );

      setWallet(res.wallet);
      setPortfolios(res.portfolios);
    } catch (err) {
      if (!retried) {
        console.warn("Bootstrap failed, clearing stale session and retrying");
        await supabase.auth.signOut();
        return bootstrap(true);
      }
      console.error("Bootstrap failed:", err);
    } finally {
      setReady(true);
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    const res = await api<{ wallet: Wallet; portfolios: Portfolio[] }>(
      "bootstrap",
      { method: "POST", body: {} },
    );
    setWallet(res.wallet);
  }, []);

  const refreshPortfolios = useCallback(async () => {
    const res = await api<{ wallet: Wallet; portfolios: Portfolio[] }>(
      "bootstrap",
      { method: "POST", body: {} },
    );
    setPortfolios(res.portfolios);
  }, []);

  useEffect(() => {
    bootstrap().then(() => {
      api<{ stale?: boolean }>("events", {
        params: { sportKey: "basketball_nba" },
      })
        .then((res) => {
          if (res.stale) setDemoMode(true);
        })
        .catch((err) => {
          if (err instanceof ApiError && err.code === "QUOTA_EXCEEDED") {
            setDemoMode(true);
          }
        });
    });
  }, [bootstrap]);

  useEffect(() => {
    if (!demoMode || refundingRef.current) return;
    refundingRef.current = true;
    (async () => {
      try {
        const res = await api<{ refunded: number; balance: number }>(
          "refundOpenBets",
          { method: "POST", body: {} },
        );
        if (res.refunded > 0) {
          setWallet((prev) =>
            prev ? { ...prev, balance: res.balance } : prev,
          );
        }
      } catch (err) {
        console.warn("Refund open bets:", err);
      } finally {
        refundingRef.current = false;
      }
    })();
  }, [demoMode]);

  return (
    <Ctx.Provider
      value={{
        ready,
        userId,
        wallet,
        portfolios,
        demoMode,
        setDemoMode,
        refreshWallet,
        refreshPortfolios,
        setWallet,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
