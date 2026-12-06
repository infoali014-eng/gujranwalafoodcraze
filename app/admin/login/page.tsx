'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, supabaseConfigError } from '@/lib/supabase';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!supabase) {
      setErrorMsg(supabaseConfigError ?? 'Supabase is not configured.');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
  setErrorMsg(error.message);
  return;
}

    router.push('/admin');
  };

  return (
    <div className="min-h-screen bg-[#fef2dc] flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white rounded-lg border-2 border-[#c40c18] p-6 shadow-md">
        <div className="flex flex-col items-center mb-5">
          <img
            src="/logo.png"
            alt="Gujranwala Food Craze"
            className="w-16 h-16 rounded-full object-cover border-2 border-[#ffbd59] mb-2"
          />
          <h1 className="font-display text-2xl uppercase text-[#c40c18]">
            Admin Login
          </h1>
          <p className="text-xs text-[#1f140e]/60">
            Gujranwala Food Craze Control Panel
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="email"
            placeholder="Admin Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full rounded-md border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full rounded-md border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
          />

          {errorMsg && (
            <p className="text-xs font-semibold text-[#c40c18]">{errorMsg}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-lg uppercase py-2.5 active:opacity-85 disabled:opacity-50"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}