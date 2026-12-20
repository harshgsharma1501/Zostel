import { createContext, useContext, useState, useEffect } from 'react';
import api, { setCsrfToken, setAuthToken } from '../utils/api';

const AuthContext = createContext(null);

function hasSessionHint() {
  return typeof document !== 'undefined' && document.cookie.includes('zostel_csrf=');
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => hasSessionHint());

  useEffect(() => {
    if (!hasSessionHint()) {
      setLoading(false);
      return;
    }
    let active = true;
    api.get('/auth/me')
      .then(({ data }) => {
        if (active) {
          if (data?.csrfToken) setCsrfToken(data.csrfToken);
          setUser(data);
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    setAuthToken(data.token);
    setCsrfToken(data.csrfToken);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAuthToken(null);
      setCsrfToken(null);
      setUser(null);
    }
  };

  const hasRole = (...roles) => user && roles.includes(user.role);

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
