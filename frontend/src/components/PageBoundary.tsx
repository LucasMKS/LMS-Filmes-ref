import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

class Boundary extends Component<{ children:ReactNode }, {failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() { return {failed:true}; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="lm-wrap lm-reload" role="alert">
      <h1>Não foi possível abrir esta página</h1>
      <p>Confira a conexão e tente recarregar.</p>
      <button onClick={() => window.location.reload()}>Recarregar página</button>
    </div>;
  }
}

// Redefine o estado da ficha anterior, inclusive ao trocar entre dois títulos do mesmo tipo.
export function PageBoundary({children}:{children:ReactNode}) {
  const {pathname} = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
}
