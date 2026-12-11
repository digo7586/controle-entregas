import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { dataMode } from '../data';
import { fetchSession, loginWithGoogle, logout, onApiSlow, type SessionUser } from '../data/apiRepo';

interface AuthState {
  user: SessionUser | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({ user: null, signOut: async () => {} });
export const useAuth = () => useContext(AuthContext);

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, cfg: Record<string, unknown>) => void;
        };
      };
    };
  }
}

function LoginScreen({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const buttonRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;
    const init = () => {
      if (cancelled || !window.google || !buttonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }) => {
          setBusy(true);
          setError('');
          try {
            onLogin(await loginWithGoogle(credential));
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Não consegui entrar. Tente de novo.');
          } finally {
            setBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        locale: 'pt-BR',
        width: 280,
      });
    };
    if (window.google) {
      init();
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = init;
      script.onerror = () => setError('Não consegui carregar o login do Google. Confira a internet.');
      document.head.appendChild(script);
    }
    return () => { cancelled = true; };
  }, [onLogin]);

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <h1>Controle de Entregas</h1>
        <p className="hint">
          Entre com sua conta Google para ver suas entregas em qualquer aparelho.
          Seus dados ficam salvos na nuvem, só para você.
        </p>
        {GOOGLE_CLIENT_ID ? (
          <div ref={buttonRef} className="login-button" aria-busy={busy} />
        ) : (
          <p className="login-warning" role="alert">
            Login ainda não configurado: falta definir <code>VITE_GOOGLE_CLIENT_ID</code> no
            ambiente do site (e <code>GOOGLE_CLIENT_ID</code> no servidor). Veja o README.
          </p>
        )}
        {busy && <p className="hint">Entrando… (a primeira vez pode demorar, o servidor acorda)</p>}
        {error && <p className="login-warning" role="alert">{error}</p>}
      </div>
    </div>
  );
}

/**
 * Portão de login: em modo local, deixa passar direto; em modo api,
 * confere a sessão e mostra a tela de login Google se não houver.
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(dataMode === 'api');
  const [checkError, setCheckError] = useState('');
  const [slow, setSlow] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    setCheckError('');
    try {
      setUser(await fetchSession());
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Não consegui falar com o servidor.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (dataMode !== 'api') return;
    onApiSlow(setSlow);
    void check();
    const onUnauthorized = () => setUser(null);
    window.addEventListener('ce:unauthorized', onUnauthorized);
    return () => {
      onApiSlow(null);
      window.removeEventListener('ce:unauthorized', onUnauthorized);
    };
  }, [check]);

  const signOut = useCallback(async () => {
    await logout();
    setUser(null);
  }, []);

  if (dataMode !== 'api') {
    return <AuthContext.Provider value={{ user: null, signOut }}>{children}</AuthContext.Provider>;
  }

  if (checking) {
    return (
      <div className="login-wrap">
        <p className="empty-line">
          {slow ? 'Acordando o servidor… pode levar até um minuto na primeira vez.' : 'Carregando…'}
        </p>
      </div>
    );
  }

  if (checkError) {
    return (
      <div className="login-wrap">
        <div className="card login-card">
          <h1>Controle de Entregas</h1>
          <p className="login-warning" role="alert">{checkError}</p>
          <button className="btn primary" onClick={() => void check()}>Tentar de novo</button>
        </div>
      </div>
    );
  }

  if (!user) return <LoginScreen onLogin={setUser} />;

  return <AuthContext.Provider value={{ user, signOut }}>{children}</AuthContext.Provider>;
}
