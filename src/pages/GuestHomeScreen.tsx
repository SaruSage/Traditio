import { useEffect, useRef, useState } from 'react';
import { NavUpTriangle } from '../components/GuestNavIcons';
import { ALL_APPS, ALL_APP_IDS, type AppId } from '../components/TraditioApps';
import { TranslatorScreen } from './TranslatorScreen';
import { BankScreen } from './BankScreen';
import { NutiumScreen } from './NutiumScreen';

interface GuestHomeScreenProps {
  onBackToWelcome: () => void;
  initialQuickApps?: AppId[];
  availableApps?: AppId[];
  userName?: string;
  onQuickAppsSaved?: (apps: AppId[]) => void;
}

type NoticeState = 'opening' | 'open' | 'closing' | 'closed';
type LaunchTarget = AppId | 'configuracoes';

interface LaunchOverlayState {
  target: LaunchTarget;
  phase: 'grow' | 'fade';
}

const DEFAULT_GUEST_APPS: AppId[] = ['perfil', 'consultatio', 'mapas', 'tradutor'];

export function GuestHomeScreen({
  onBackToWelcome,
  initialQuickApps = DEFAULT_GUEST_APPS,
  availableApps = ALL_APP_IDS,
  userName,
  onQuickAppsSaved,
}: GuestHomeScreenProps) {
  const [noticeState, setNoticeState] = useState<NoticeState>('opening');
  const [sunSpinKey, setSunSpinKey] = useState(1);

  // Drawer state & clockwise triangle rotation
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [triangleAngle, setTriangleAngle] = useState(0);

  // Quick-access apps (4 slots; null when emptied during edit)
  const [quickSlots, setQuickSlots] = useState<(AppId | null)[]>(initialQuickApps);
  const [isEditing, setIsEditing] = useState(false);
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const [showMissingError, setShowMissingError] = useState(false);

  // Active app screen & "Ainda por vir" state
  const [openApp, setOpenApp] = useState<AppId | null>(null);
  const [activeComingSoon, setActiveComingSoon] = useState<boolean>(false);

  // 300ms grow-to-white + 200ms fade-out launch transition
  const [launchOverlay, setLaunchOverlay] = useState<LaunchOverlayState | null>(null);
  const launchTimersRef = useRef<number[]>([]);

  // Sync initial apps when switching between guest and logged-in entry
  useEffect(() => {
    setQuickSlots(initialQuickApps);
  }, [initialQuickApps]);

  // Finish opening animation after 500ms
  useEffect(() => {
    if (noticeState !== 'opening') return;
    const timer = window.setTimeout(() => setNoticeState('open'), 500);
    return () => window.clearTimeout(timer);
  }, [noticeState]);

  // Finish closing animation after 500ms
  useEffect(() => {
    if (noticeState !== 'closing') return;
    const timer = window.setTimeout(() => setNoticeState('closed'), 500);
    return () => window.clearTimeout(timer);
  }, [noticeState]);

  // Stop red bounce error after 1s
  useEffect(() => {
    if (!showMissingError) return;
    const timer = window.setTimeout(() => setShowMissingError(false), 1000);
    return () => window.clearTimeout(timer);
  }, [showMissingError]);

  // Cleanup launch transition timers on unmount
  useEffect(() => {
    return () => {
      launchTimersRef.current.forEach((t) => window.clearTimeout(t));
      launchTimersRef.current = [];
    };
  }, []);

  function triggerSunSpin() {
    setSunSpinKey((prev) => prev + 1);
  }

  function handleCloseNotice() {
    if (noticeState === 'closing' || noticeState === 'closed') return;
    triggerSunSpin();
    setNoticeState('closing');
  }

  function handleSunClick() {
    triggerSunSpin();
    if (isDrawerOpen) {
      // Closing drawer first if open so the notice is visible
      setIsDrawerOpen(false);
      setTriangleAngle((prev) => prev + 180);
      setIsEditing(false);
      setActiveComingSoon(false);
      setNoticeState('opening');
      return;
    }
    if (noticeState === 'closed') {
      setNoticeState('opening');
    } else if (noticeState === 'open') {
      setNoticeState('closing');
    }
  }

  function handleToggleDrawer() {
    const nextOpen = !isDrawerOpen;
    setIsDrawerOpen(nextOpen);
    setTriangleAngle((prev) => prev + 180); // Always rotates clockwise!
    if (!nextOpen) {
      setIsEditing(false);
      setShowMissingError(false);
      setActiveComingSoon(false);
    }
  }

  function handleLaunchApp(target: LaunchTarget) {
    if (isEditing || launchOverlay) return;

    launchTimersRef.current.forEach((t) => window.clearTimeout(t));
    launchTimersRef.current = [];

    // Phase 1 (0 -> 300ms): icon grows on screen while screen fades to solid white
    setLaunchOverlay({ target, phase: 'grow' });

    const revealTimer = window.setTimeout(() => {
      if (target === 'tradutor' || target === 'banco' || target === 'nutium') {
        setOpenApp(target);
        setActiveComingSoon(false);
      } else {
        setOpenApp(null);
        if (!isDrawerOpen) {
          setIsDrawerOpen(true);
          setTriangleAngle((prev) => prev + 180);
        }
        setActiveComingSoon(true);
      }
      // Phase 2 (300 -> 500ms): white overlay & enlarged icon fade to transparent
      setLaunchOverlay({ target, phase: 'fade' });
    }, 300);

    const endTimer = window.setTimeout(() => {
      setLaunchOverlay(null);
    }, 500);

    launchTimersRef.current = [revealTimer, endTimer];
  }

  function handleReturnFromComingSoon() {
    setActiveComingSoon(false);
  }

  function handleRemoveQuickSlot(index: number) {
    setQuickSlots((prev) => {
      const next = [...prev];
      next[index] = null;
      return next;
    });
    setShowMissingError(false);
  }

  function handleAddQuickApp(appId: AppId) {
    setQuickSlots((prev) => {
      const firstEmpty = prev.findIndex((slot) => slot === null);
      if (firstEmpty === -1) return prev;
      const next = [...prev];
      next[firstEmpty] = appId;
      return next;
    });
    setShowMissingError(false);
  }

  function handleSaveOrEdit() {
    if (!isEditing) {
      setIsEditing(true);
      setShowMissingError(false);
      return;
    }

    const hasEmpty = quickSlots.some((slot) => slot === null);
    if (hasEmpty) {
      // No text message — empty slots turn red and jump for 1 second
      setShowMissingError(true);
      setErrorShakeKey((prev) => prev + 1);
      return;
    }

    setIsEditing(false);
    setShowMissingError(false);
    onQuickAppsSaved?.(quickSlots.filter((id): id is AppId => id !== null));
  }

  const assignedSet = new Set(quickSlots.filter((id): id is AppId => id !== null));
  const otherApps = availableApps.filter((id) => !assignedSet.has(id));
  const hasEmptySlot = quickSlots.some((slot) => slot === null);

  function renderLaunchIcon(target: LaunchTarget) {
    if (target === 'configuracoes') {
      return (
        <span className="app-launch-settings-label" aria-hidden="true">
          Configurações
        </span>
      );
    }
    return ALL_APPS[target].renderIcon();
  }

  return (
    <main className="guest-screen">
      {/* Full-screen 300ms grow-to-white + 200ms fade-out launch overlay */}
      {launchOverlay && (
        <div
          className={`app-launch-overlay app-launch-overlay--${launchOverlay.phase}`}
          aria-hidden="true"
        >
          <div className={`app-launch-icon app-launch-icon--${launchOverlay.phase}`}>
            {renderLaunchIcon(launchOverlay.target)}
          </div>
        </div>
      )}

      {/* Opened full-screen apps (Translator, Banco Nacional & Nutium) */}
      {openApp === 'tradutor' ? (
        <TranslatorScreen onClose={() => setOpenApp(null)} />
      ) : openApp === 'banco' ? (
        <BankScreen
          onClose={() => setOpenApp(null)}
          userProfile={{ fullName: userName }}
        />
      ) : openApp === 'nutium' ? (
        <NutiumScreen onClose={() => setOpenApp(null)} userName={userName} />
      ) : (
        <>
          {/* Top Header */}
      <header className="guest-header">
        <button
          type="button"
          className="guest-brand"
          onClick={onBackToWelcome}
          aria-label="Voltar para a tela inicial"
        >
          TRADITIO
        </button>

        <button
          type="button"
          className="guest-sun-btn"
          onClick={handleSunClick}
          aria-label={
            noticeState === 'closed'
              ? 'Abrir aviso de boas-vindas'
              : 'Fechar aviso de boas-vindas'
          }
        >
          <svg
            className="guest-sun-svg"
            viewBox="0 0 80 68"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <g
              key={sunSpinKey}
              className="guest-sun-spin-group guest-sun-spin-group--active"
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
            </g>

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
        </button>
      </header>

      {/* Welcome Notice Balloon */}
      <section className="guest-content">
        {noticeState !== 'closed' && (
          <div
            className={`guest-notice-wrapper ${
              noticeState === 'opening'
                ? 'guest-notice-wrapper--opening'
                : noticeState === 'closing'
                  ? 'guest-notice-wrapper--closing'
                  : ''
            }`}
            role="dialog"
            aria-label="Aviso de boas-vindas de Traditio"
          >
            <div className="guest-notice-pointer" aria-hidden="true" />
            <div className="guest-notice-card">
              <p className="guest-notice-text">
                Em nome da grande nação de Traditio, damos-te as boas vindas.
              </p>
              <p className="guest-notice-text">
                Caso queiras pedir a cidadania de nosso país, acesse a área de Documentação e entre
                com seu pedido.
              </p>
              <p className="guest-notice-text">
                A cidadania te permitirá participar de eleições, concorrer a cargos, integrar
                oficialmente a história do país, entre outras coisas.
              </p>
              <p className="guest-notice-text">
                De todo modo, fique à vontade para ver mais sobre Traditio e sua cultura.
              </p>

              <button
                type="button"
                className="guest-notice-close"
                onClick={handleCloseNotice}
                aria-label="Fechar aviso"
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <line
                    x1="4"
                    y1="4"
                    x2="20"
                    y2="20"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="20"
                    y1="4"
                    x2="4"
                    y2="20"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Expandable Bottom White Sheet / Apps Drawer */}
      <section
        className={`apps-sheet ${isDrawerOpen ? 'apps-sheet--open' : ''}`}
        aria-label="Menu de aplicativos"
      >
        {activeComingSoon ? (
          <div className="coming-soon-view">
            <p className="coming-soon-text">Ainda por vir</p>
            <button
              type="button"
              className="coming-soon-return-btn"
              onClick={handleReturnFromComingSoon}
            >
              Retornar
            </button>
          </div>
        ) : (
          <>
            {/* Quick-access circles row + rotating triangle */}
            <nav className="guest-bottom-bar" aria-label="Acesso rápido">
              {[0, 1].map((slotIdx) => {
                const appId = quickSlots[slotIdx];
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    className="guest-nav-circle"
                    aria-label={appId ? ALL_APPS[appId].label.replace('\n', ' ') : 'Espaço vazio'}
                    onClick={() => {
                      if (appId) handleLaunchApp(appId);
                    }}
                  >
                    {appId ? ALL_APPS[appId].renderIcon() : null}
                  </button>
                );
              })}

              <button
                type="button"
                className="guest-nav-triangle-btn"
                onClick={handleToggleDrawer}
                aria-expanded={isDrawerOpen}
                aria-label={isDrawerOpen ? 'Recolher aplicativos' : 'Expandir aplicativos'}
              >
                <span
                  className="guest-nav-triangle-rotator"
                  style={{ transform: `rotate(${triangleAngle}deg)` }}
                >
                  <NavUpTriangle />
                </span>
              </button>

              {[2, 3].map((slotIdx) => {
                const appId = quickSlots[slotIdx];
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    className="guest-nav-circle"
                    aria-label={appId ? ALL_APPS[appId].label.replace('\n', ' ') : 'Espaço vazio'}
                    onClick={() => {
                      if (appId) handleLaunchApp(appId);
                    }}
                  >
                    {appId ? ALL_APPS[appId].renderIcon() : null}
                  </button>
                );
              })}
            </nav>

            {/* Drawer Content (Apps Grid, Edit Mode, Configurações) */}
            <div className="apps-drawer-body" aria-hidden={!isDrawerOpen}>
              {/* Top 2x2 Quick-Access Grid */}
              <div className="apps-grid">
                {quickSlots.map((appId, slotIdx) => {
                  if (!appId) {
                    return (
                      <div
                        key={`empty-${slotIdx}-${showMissingError ? errorShakeKey : 'idle'}`}
                        className={`app-card app-card--empty ${
                          showMissingError ? 'app-card--error-jump' : ''
                        }`}
                        aria-label="Espaço de acesso rápido vazio"
                      />
                    );
                  }

                  const app = ALL_APPS[appId];
                  return (
                    <div key={appId} className="app-card-wrapper">
                      <button
                        type="button"
                        className="app-card"
                        onClick={() => {
                          if (!isEditing) handleLaunchApp(appId);
                        }}
                      >
                        <div className="app-card-icon">{app.renderIcon()}</div>
                        <span className="app-card-label">{app.label}</span>
                      </button>

                      {isEditing && (
                        <button
                          type="button"
                          className="app-card-badge app-card-badge--remove"
                          onClick={() => handleRemoveQuickSlot(slotIdx)}
                          aria-label={`Remover ${app.label.replace('\n', ' ')}`}
                        >
                          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                            <line
                              x1="2"
                              y1="2"
                              x2="10"
                              y2="10"
                              stroke="#FFFFFF"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                            />
                            <line
                              x1="10"
                              y1="2"
                              x2="2"
                              y2="10"
                              stroke="#FFFFFF"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Edit / Save Action */}
              <button type="button" className="apps-edit-link" onClick={handleSaveOrEdit}>
                {isEditing ? 'SALVAR' : 'EDITAR APPS DE ACESSO RÁPIDO'}
              </button>

              {/* Horizontal Divider */}
              <div className="apps-divider" aria-hidden="true" />

              {/* Bottom Available Apps Grid */}
              <div className="apps-grid">
                {otherApps.map((appId) => {
                  const app = ALL_APPS[appId];
                  const canAdd = isEditing && hasEmptySlot;
                  return (
                    <div key={appId} className="app-card-wrapper">
                      <button
                        type="button"
                        className="app-card"
                        onClick={() => {
                          if (canAdd) {
                            handleAddQuickApp(appId);
                          } else if (!isEditing) {
                            handleLaunchApp(appId);
                          }
                        }}
                      >
                        <div className="app-card-icon">{app.renderIcon()}</div>
                        <span className="app-card-label">{app.label}</span>
                      </button>

                      {canAdd && (
                        <button
                          type="button"
                          className="app-card-badge app-card-badge--add"
                          onClick={() => handleAddQuickApp(appId)}
                          aria-label={`Adicionar ${app.label.replace('\n', ' ')}`}
                        >
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <line
                              x1="6"
                              y1="1.8"
                              x2="6"
                              y2="10.2"
                              stroke="#FFFFFF"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                            />
                            <line
                              x1="1.8"
                              y1="6"
                              x2="10.2"
                              y2="6"
                              stroke="#FFFFFF"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                            />
                          </svg>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Configurações button */}
              <button
                type="button"
                className="apps-settings-btn"
                onClick={() => handleLaunchApp('configuracoes')}
              >
                Configurações
              </button>
            </div>
          </>
        )}
      </section>
        </>
      )}
    </main>
  );
}
