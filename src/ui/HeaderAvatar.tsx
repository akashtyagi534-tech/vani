import { useApp } from '../store/AppStore';
import { Orb } from './Orb';
import { Avatar3D } from './Avatar3D';

/**
 * Round neumorphic avatar bubble shown in headers (Home, settings pages, tabs).
 * Uses Vani's own procedural Orb / stylised Avatar3D — never a copied third-party asset.
 * Tapping it opens Settings → Persona.
 */
export function HeaderAvatar({
  size = 48,
  onClick,
  label = 'Vani avatar aur persona',
}: {
  size?: number;
  onClick?: () => void;
  label?: string;
}) {
  const { data, navigate } = useApp();
  const avatar3d = data.flags['ui.avatar3d'] === true;
  return (
    <button
      type="button"
      className="avatar-bubble"
      style={{ width: size, height: size }}
      aria-label={label}
      onClick={onClick ?? (() => navigate('settings/persona'))}
    >
      <span className="avatar-bubble-inner" aria-hidden="true">
        {avatar3d ? (
          <Avatar3D
            styleId={data.settings.orbStyle}
            state="idle"
            mood={data.settings.mood}
            size={size}
            reduceMotion={data.settings.reduceMotion}
          />
        ) : (
          <Orb styleId={data.settings.orbStyle} state="idle" size={size} />
        )}
      </span>
    </button>
  );
}
