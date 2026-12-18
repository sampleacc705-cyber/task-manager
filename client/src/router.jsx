import { createContext, useContext } from 'react';

export const RouterContext = createContext({ path: '/', navigate: () => {} });
export const useRouter = () => useContext(RouterContext);

// An <a> that changes page without reloading; normal browser behaviour for new-tab clicks.
export function Link({ to, children, onClick, ...rest }) {
  const { navigate } = useRouter();
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
