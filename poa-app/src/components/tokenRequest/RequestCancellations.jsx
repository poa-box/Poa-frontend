import React, { createContext, useContext, useRef, useState } from 'react';

const Cancellations = createContext(null);
export const useRequestCancellations = () => useContext(Cancellations);

// Approvers can cancel their own request from either History or Approvals.
// Keep one lock above both views, including while either view is closed.
export function RequestCancellations({ children }) {
  const [state, setState] = useState(() => ({ active: null, confirmed: new Set() }));
  const current = useRef(state);
  const publish = next => {
    current.current = next;
    setState(next);
  };
  const begin = id => {
    if (current.current.active !== null || current.current.confirmed.has(String(id))) return false;
    publish({ ...current.current, active: String(id) });
    return true;
  };
  const finish = (id, success) => {
    if (current.current.active !== String(id)) return;
    const { confirmed } = current.current;
    publish({ active: null, confirmed: success ? new Set([...confirmed, String(id)]) : confirmed });
  };
  return <Cancellations.Provider value={{ ...state, begin, finish }}>{children}</Cancellations.Provider>;
}
