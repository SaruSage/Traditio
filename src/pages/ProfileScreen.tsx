import { useEffect, useRef, useState } from 'react';
import { NavUserIcon } from '../components/GuestNavIcons';
import { formatBirthDateDisplay } from '../utils/formHelpers';

export interface ProfileData {
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  firstTraditionYear: string;
  photoUrl?: string;
  phoneNumber?: string;
  registrationNumber?: string;
  citizenshipYear?: string;
  politicalPermission?: boolean;
  role?: string;
}

interface ProfileScreenProps {
  profile: ProfileData;
  onClose: () => void;
}

type ProfileSubView = 'main' | 'sun-detail';
type TransitionPhase = 'in' | 'out';

const TRANSITION_MID_MS = 450;
const TRANSITION_TOTAL_MS = 750;

function ProfileHeaderSun() {
  return (
    <svg
      className="profile-header-sun-svg"
      viewBox="0 0 80 68"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="40" cy="34" r="9.2" fill="#FFDF00" />
      <polygon points="40,10 44,17 40,24 36,17" fill="#FFDF00" />
      <polygon points="64,34 57,38 50,34 57,30" fill="#FFDF00" />
      <polygon points="40,58 44,51 40,44 36,51" fill="#FFDF00" />
      <polygon points="16,34 23,38 30,34 23,30" fill="#FFDF00" />
      <polygon
        points="40,16 42,20 40,24 38,20"
        fill="#FFDF00"
        transform="rotate(45 40 34)"
      />
      <polygon
        points="40,16 42,20 40,24 38,20"
        fill="#FFDF00"
        transform="rotate(135 40 34)"
      />
      <polygon
        points="40,16 42,20 40,24 38,20"
        fill="#FFDF00"
        transform="rotate(225 40 34)"
      />
      <polygon
        points="40,16 42,20 40,24 38,20"
        fill="#FFDF00"
        transform="rotate(315 40 34)"
      />
      <polygon
        points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
        fill="#FFFFFF"
        transform="translate(71, 14)"
      />
      <polygon
        points="0,-4 1.1,-1.3 4,-1.3 1.6,0.5 2.5,3.2 0,1.6 -2.5,3.2 -1.6,0.5 -4,-1.3 -1.1,-1.3"
        fill="#FFFFFF"
        transform="translate(9, 53)"
      />
    </svg>
  );
}

function IdCardYellowSun() {
  return (
    <svg
      className="profile-id-sun-svg"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="9.5" fill="#FFDF00" />
      <polygon points="32,6 36.2,13.5 32,21 27.8,13.5" fill="#FFDF00" />
      <polygon points="58,32 50.5,36.2 43,32 50.5,27.8" fill="#FFDF00" />
      <polygon points="32,58 36.2,50.5 32,43 27.8,50.5" fill="#FFDF00" />
      <polygon points="6,32 13.5,36.2 21,32 13.5,27.8" fill="#FFDF00" />
      <polygon
        points="32,12.5 34.4,17 32,21.5 29.6,17"
        fill="#FFDF00"
        transform="rotate(45 32 32)"
      />
      <polygon
        points="32,12.5 34.4,17 32,21.5 29.6,17"
        fill="#FFDF00"
        transform="rotate(135 32 32)"
      />
      <polygon
        points="32,12.5 34.4,17 32,21.5 29.6,17"
        fill="#FFDF00"
        transform="rotate(225 32 32)"
      />
      <polygon
        points="32,12.5 34.4,17 32,21.5 29.6,17"
        fill="#FFDF00"
        transform="rotate(315 32 32)"
      />
    </svg>
  );
}

export function ProfileScreen({ profile, onClose }: ProfileScreenProps) {
  const [subView, setSubView] = useState<ProfileSubView>('main');
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
    };
  }, []);

  function runSubViewTransition(nextView: ProfileSubView) {
    if (transitionPhase) return;
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];

    setTransitionPhase('in');

    const midTimer = window.setTimeout(() => {
      setSubView(nextView);
      setTransitionPhase('out');
    }, TRANSITION_MID_MS);

    const endTimer = window.setTimeout(() => {
      setTransitionPhase(null);
    }, TRANSITION_TOTAL_MS);

    timersRef.current = [midTimer, endTimer];
  }

  const displayName = profile.fullName?.trim() || 'Visitante';
  const displayBirthDate = formatBirthDateDisplay(profile.birthDate, '(Não informado)');
  const displayPhone = profile.phoneNumber?.trim() || '(Não possui)';
  const displayNR = profile.registrationNumber?.trim() || '(Não possui)';
  const isCitizen = Boolean(profile.registrationNumber?.trim() && profile.politicalPermission);
  const displayCitizenshipYear =
    profile.firstTraditionYear?.trim() ||
    profile.citizenshipYear?.trim() ||
    String(new Date().getFullYear());
  const displayPolitical = profile.politicalPermission ? 'Permitida' : 'Não permitido(a)';
  const displayFirstYear = profile.firstTraditionYear?.trim() || 'ANO';

  if (subView === 'sun-detail') {
    return (
      <section
        className="profile-landscape-stage"
        aria-label="Carteira de identidade nacional expandida"
      >
        {transitionPhase && (
          <div
            className={`profile-transition-overlay profile-transition-overlay--${transitionPhase}`}
            aria-hidden="true"
          >
            <div className={`profile-transition-icon profile-transition-icon--${transitionPhase}`}>
              <NavUserIcon />
            </div>
          </div>
        )}

        <div className="profile-landscape-card">
          <div className="profile-land-top">
            <div className="profile-land-photo" aria-hidden="true">
              {profile.photoUrl ? (
                <img src={profile.photoUrl} alt="" className="profile-photo-img" />
              ) : (
                <NavUserIcon />
              )}
            </div>

            <div className="profile-land-top-right">
              <header className="profile-land-banner">
                <span className="profile-land-brand">TRADITIO</span>
                <ProfileHeaderSun />
              </header>

              <div className="profile-land-heading-block">
                <h1 className="profile-land-title">Sua carteira de identidade nacional</h1>
                <p className="profile-land-inline-row">
                  <span className="profile-land-label">Nome completo: </span>
                  <span className="profile-land-value">{displayName}</span>
                </p>
                <p className="profile-land-inline-row">
                  <span className="profile-land-label">Data de nascimento: </span>
                  <span className="profile-land-value">{displayBirthDate}</span>
                </p>
              </div>
            </div>
          </div>

          <div className="profile-land-bottom">
            <div className="profile-land-details">
              <p className="profile-land-inline-row">
                <span className="profile-land-label">Número de Registro (NR): </span>
                <span className="profile-land-value">{displayNR}</span>
              </p>
              <p className="profile-land-inline-row">
                <span className="profile-land-label">Número de telefone: </span>
                <span className="profile-land-value">{displayPhone}</span>
              </p>
              <p className="profile-land-inline-row">
                <span className="profile-land-label">Permissão para participação política: </span>
                <span className="profile-land-value">{displayPolitical}</span>
              </p>
              <p className="profile-land-inline-row">
                <span className="profile-land-label">Ocupação: </span>
                <span className="profile-land-value">
                  {profile.role?.trim() || 'Nenhuma declarada'}
                </span>
              </p>
            </div>

            <div className="profile-land-right-col">
              <p className="profile-land-citizenship">
                {isCitizen ? (
                  <>
                    CIDADÃO
                    <br />
                    DE TRADITIO
                    <span className="profile-land-citizenship-since">
                      desde {displayCitizenshipYear}
                    </span>
                  </>
                ) : (
                  <>
                    NÃO CIDADÃO
                    <br />
                    DE TRADITIO
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="profile-land-exit-btn"
            onClick={() => runSubViewTransition('main')}
          >
            SAIR
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="profile-screen" aria-label="Perfil de Traditio">
      {transitionPhase && (
        <div
          className={`profile-transition-overlay profile-transition-overlay--${transitionPhase}`}
          aria-hidden="true"
        >
          <div className={`profile-transition-icon profile-transition-icon--${transitionPhase}`}>
            <NavUserIcon />
          </div>
        </div>
      )}

      {/* Top curved Traditio blue header */}
      <header className="profile-header">
        <span className="profile-header-brand">TRADITIO</span>
        <ProfileHeaderSun />
      </header>

      <div className="profile-body">
        {/* Avatar + User Name */}
        <div className="profile-hero">
          <div className="profile-avatar-circle" aria-hidden="true">
            {profile.photoUrl ? (
              <img src={profile.photoUrl} alt="" className="profile-photo-img" />
            ) : (
              <NavUserIcon />
            )}
          </div>
          <h1 className="profile-hero-name">{displayName}</h1>
        </div>

        {/* National Identity Card Section */}
        <div className="profile-section">
          <h2 className="profile-section-title">Sua carteira de identidade nacional</h2>

          <div className="profile-id-card">
            <div className="profile-id-top">
              <div className="profile-id-photo" aria-hidden="true">
                {profile.photoUrl ? (
                  <img src={profile.photoUrl} alt="" className="profile-photo-img" />
                ) : (
                  <NavUserIcon />
                )}
              </div>

              <div className="profile-id-primary-fields">
                <div className="profile-id-field">
                  <span className="profile-id-label">Nome completo:</span>
                  <span className="profile-id-value">{displayName}</span>
                </div>

                <div className="profile-id-field">
                  <span className="profile-id-label">Data de nascimento:</span>
                  <span className="profile-id-value">{displayBirthDate}</span>
                </div>

                <p className="profile-id-citizenship">
                  {isCitizen ? (
                    <>
                      CIDADÃO DE TRADITIO
                      <span className="profile-id-citizenship-since">
                        {' '}
                        desde {displayCitizenshipYear}
                      </span>
                    </>
                  ) : (
                    'NÃO CIDADÃO DE TRADITIO'
                  )}
                </p>
              </div>

              <button
                type="button"
                className="profile-id-sun-btn"
                onClick={() => runSubViewTransition('sun-detail')}
                aria-label="Abrir detalhes da carteira de identidade nacional"
              >
                <IdCardYellowSun />
              </button>
            </div>

            <div className="profile-id-details">
              <p className="profile-id-row">
                <span className="profile-id-label">Número de Registro (NR): </span>
                <span className="profile-id-value">{displayNR}</span>
              </p>
              <p className="profile-id-row">
                <span className="profile-id-label">Número de telefone: </span>
                <span className="profile-id-value">{displayPhone}</span>
              </p>
              <p className="profile-id-row">
                <span className="profile-id-label">Permissão para participação política: </span>
                <span className="profile-id-value">{displayPolitical}</span>
              </p>
              <p className="profile-id-row">
                <span className="profile-id-label">Ocupação: </span>
                <span className="profile-id-value">
                  {profile.role?.trim() || 'Nenhuma declarada'}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* First Tradition Year row */}
        <div className="profile-year-row">
          <p className="profile-year-label">
            O primeiro ano que você
            <br />
            participou da tradição
          </p>
          <div className="profile-year-box" aria-label="Primeiro ano na tradição">
            <span>{displayFirstYear}</span>
          </div>
        </div>

        {/* Info Paragraph */}
        <div className="profile-info-copy">
          <p>
            Para conseguir uma cidadania de Traditio é preciso ter participação em no mínimo 2
            (duas) tradições. Números de Registro (NR) podem ser adquiridos com comprovação de
            renda em ocupação do país.
          </p>
          <p>Permissões políticas são direito exclusivo a cidadãos de Traditio.</p>
          <p className="profile-info-copy-gap">
            Para qualquer outra dúvida, vá na seção de Documentação.
          </p>
        </div>

        {/* Exit Action */}
        <div className="profile-footer-actions">
          <button type="button" className="profile-exit-btn" onClick={onClose}>
            SAIR
          </button>
        </div>
      </div>
    </section>
  );
}
