import React, { createContext, useContext, useState, useEffect } from 'react';

interface User {
  id: number;
  username: string;
  name: string;
  role: 'admin' | 'employee';
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (user: User, token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 先检查 localStorage
    let storedToken = localStorage.getItem('token');
    let storedUser = localStorage.getItem('user');

    // 如果 localStorage 没有，检查 cookie（微信 OAuth 回调设置的）
    if (!storedToken || !storedUser) {
      const cookies = document.cookie.split(';').reduce((acc, c) => {
        const [k, ...v] = c.trim().split('=');
        acc[k] = decodeURIComponent(v.join('='));
        return acc;
      }, {} as Record<string, string>);

      if (cookies['wechat_token'] && cookies['wechat_user']) {
        storedToken = cookies['wechat_token'];
        storedUser = cookies['wechat_user'];
        // 存入 localStorage
        localStorage.setItem('token', storedToken);
        localStorage.setItem('user', storedUser);
        // 清除 cookie
        document.cookie = 'wechat_token=; max-age=0; path=/';
        document.cookie = 'wechat_user=; max-age=0; path=/';
      }
    }

    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  const login = (u: User, t: string) => {
    setUser(u);
    setToken(t);
    localStorage.setItem('token', t);
    localStorage.setItem('user', JSON.stringify(u));
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    // 清除登录标记 cookie
    document.cookie = 'logged_in=; max-age=0; path=/';
  };

  return <AuthContext.Provider value={{ user, token, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
