import lightLogo from '../../../packages/design/logos/logo-light.svg';
import logo from '../../../packages/design/logos/logo-dark.svg';
import { t } from './i18n';

export function Brand() {
  return <>
    <img className="workspace-logo-dark" src={logo} alt={t('MyOpenFlux')} />
    <img className="workspace-logo-light" src={lightLogo} alt={t('MyOpenFlux')} />
  </>;
}
