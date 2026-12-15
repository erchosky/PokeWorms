import { useState } from 'react';
import { LogIn, UserRound } from 'lucide-react';
import { ModalDialog } from '../ModalDialog';
import { AccountTabPanel } from '../online/social/AccountTabPanel';
import { useOnlineStore } from '../../store/useOnlineStore';
import { TrainerCard } from './TrainerCard';

/**
 * "Mi perfil" from the main menu: the trainer card, and either the sign-in form (guests) or the
 * account panel (which already shows the card) without going through the online hub.
 */
export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const account = useOnlineStore((s) => s.account);
  const [signIn, setSignIn] = useState(false);
  const [visitedSignIn, setVisitedSignIn] = useState(false);
  const showAccount = Boolean(account) || signIn;
  return (
    <ModalDialog panorama="kanto_meadow" open={open} onClose={onClose} title="Mi perfil" maxWidthClass="max-w-3xl">
      <div className="space-y-4">
        {!account && (
          <div className="arcade-tabs grid grid-cols-2 gap-2 text-sm font-black">
            <button type="button" className="flex items-center justify-center gap-2 cursor-pointer" aria-pressed={!signIn} onClick={() => setSignIn(false)}>
              <UserRound size={16} aria-hidden /> Progreso
            </button>
            <button
              type="button"
              className="flex items-center justify-center gap-2 cursor-pointer"
              aria-pressed={signIn}
              onClick={() => {
                setVisitedSignIn(true);
                setSignIn(true);
              }}
            >
              <LogIn size={16} aria-hidden /> Iniciar sesión
            </button>
          </div>
        )}
        {(account || visitedSignIn) && (
          <div aria-hidden={!showAccount} className={showAccount ? '' : 'tab-panel-hidden'}>
            <AccountTabPanel initialMode="login" />
          </div>
        )}
        {!account && (
          <div aria-hidden={showAccount} className={!showAccount ? '' : 'tab-panel-hidden'}>
            <TrainerCard />
          </div>
        )}
      </div>
    </ModalDialog>
  );
}

export default ProfileModal;
