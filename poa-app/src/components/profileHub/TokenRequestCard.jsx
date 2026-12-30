import React, { useId, useState } from 'react';
import { useDisclosure } from '@chakra-ui/react';
import { FiChevronDown, FiPlus } from 'react-icons/fi';
import TokenRequestModal from '@/components/tokenRequest/TokenRequestModal';
import UserRequestHistory from '@/components/tokenRequest/UserRequestHistory';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/profileHub/Participation.module.css';

export function TokenRequestCard({ hasMemberRole, embedded = false }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  const historyId = useId();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();

  if (!hasMemberRole) return null;
  const Wrapper = embedded ? 'div' : 'section';
  return (
    <Wrapper role={embedded ? 'group' : undefined} aria-label="Contribution requests">
      {!embedded && <div className={styles.heading}><h2>Contribution requests</h2></div>}
      <div className={styles.actions}>
        <button type="button" className={styles.request} onClick={onOpen}>
          <FiPlus aria-hidden />Request {tokenLabel}
        </button>
        <button type="button" className={styles.history} aria-expanded={historyOpen} aria-controls={historyId}
          onClick={() => { setVisited(true); setHistoryOpen(!historyOpen); }}>
          Request history<FiChevronDown aria-hidden />
        </button>
      </div>
      {/* Preserve in-flight cancellations and refresh subscriptions when collapsed. */}
      <div id={historyId} hidden={!historyOpen}>
        {visited && <UserRequestHistory />}
      </div>
      <TokenRequestModal isOpen={isOpen} onClose={onClose} />
    </Wrapper>
  );
}

export default TokenRequestCard;
