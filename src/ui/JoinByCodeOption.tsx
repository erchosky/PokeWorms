import { FormEvent, useState } from 'react';
import { KeyRound, LogIn } from 'lucide-react';
import { soundEngine } from '../audio/SoundEngine';
import { getOnlineClient } from '../net/onlineRuntime';
import { useGameStore } from '../store/useGameStore';
import { useOnlineStore } from '../store/useOnlineStore';

/**
 * "Tengo un código": joins a friend's online room or party straight from the main menu, without
 * hunting for the field inside the online hub. Accepts the code with or without dashes, or a whole
 * invite link pasted from WhatsApp (normalizeJoinCode understands both).
 */
export function JoinByCodeOption({ language }: { language: 'es' | 'en' }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const es = language !== 'en';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const raw = code.trim();
    if (!raw) return;
    soundEngine.playUi('confirm');
    useGameStore.getState().setScreen('online');
    void (async () => {
      await getOnlineClient();
      const online = useOnlineStore.getState();
      await online.hydrateAccount();
      await online.joinByCode(raw);
    })();
  };

  if (!open) {
    return (
      <button
        type="button"
        onMouseEnter={() => soundEngine.playUiHover()}
        onClick={() => setOpen(true)}
        className="lobby-multiplayer w-full flex items-center gap-3 p-2.5 rounded-xl bg-gradient-to-b from-emerald-200 to-teal-500 text-slate-950 text-left cursor-pointer transition-[transform,filter] duration-150 hover:brightness-110 hover:-translate-y-px active:translate-y-0.5 motion-reduce:transform-none border-2 border-[#141416] shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_3px_0_#141416]"
      >
        <span className="w-9 h-9 rounded-lg bg-slate-950/15 flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block font-black text-[0.9375rem] leading-tight">
            {es ? 'Unirse con código' : 'Join with a code'}
          </span>
          <span className="block text-[0.6875rem] font-bold text-slate-950/75 leading-snug">
            {es ? 'Un amigo te pasa el código de su sala o grupo' : "A friend's room or party code"}
          </span>
        </span>
      </button>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="w-full flex items-center gap-2 p-2 rounded-xl bg-slate-950/90 border-2 border-emerald-300/80 shadow-[0_3px_0_#141416]"
    >
      <label className="relative flex-1 min-w-0">
        <span className="sr-only">{es ? 'Código de sala o de grupo' : 'Room or party code'}</span>
        <KeyRound
          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          autoFocus
          type="text"
          maxLength={200}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={es ? 'Código o enlace' : 'Code or link'}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className="w-full min-h-11 pl-9 pr-2 rounded-lg bg-slate-800 border border-slate-600 text-sm font-mono font-black uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:font-bold"
        />
      </label>
      <button
        type="submit"
        disabled={!code.trim()}
        className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-sm cursor-pointer disabled:opacity-40"
      >
        <LogIn className="w-4 h-4" aria-hidden="true" /> {es ? 'Entrar' : 'Join'}
      </button>
    </form>
  );
}

