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
  return (
    <ModalDialog open={open} onClose={onClose} title="Mi perfil" maxWidthClass="max-w-3xl">
      <div className="space-y-4">
        {!account && <TrainerCard />}
        <AccountTabPanel />
      </div>
    </ModalDialog>
  );
}

export default ProfileModal;
