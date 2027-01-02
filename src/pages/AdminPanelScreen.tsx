import { useEffect, useState } from 'react';
import {
  fetchCitizensFromFirestore,
  getCloudSyncStatus,
  getLastCloudSyncError,
  setCitizenBankBalanceInFirestore,
  subscribeCloudSyncStatus,
  TRADITIO_CLOUD_SYNC_EVENT,
  type CloudSyncStatus,
} from '../services/traditioFirestore';
import { NavUserIcon } from '../components/GuestNavIcons';
import { ALL_APPS, ALL_APP_IDS, type AppId } from '../components/TraditioApps';
import { formatBirthDateDisplay, MIN_TRADITION_YEAR } from '../utils/formHelpers';
import {
  createManagedUser,
  deleteManagedUserPermanently,
  loadActivityLog,
  loadAllDocRequests,
  loadManagedUsers,
  logActivity,
  resolveProposedChangesRequest,
  updateDocRequestStatus,
  updateManagedUser,
  type ActivityLogEntry,
  type DocChangeRequest,
  type DocRequestStatus,
  type ManagedUser,
  type ProposedChangeField,
} from '../utils/adminStore';
import { isMasterAdminCredentials, loadSession } from '../utils/sessionStorage';
import { BankScreen } from './BankScreen';
import { NutiumScreen } from './NutiumScreen';

interface AdminPanelScreenProps {
  onClose: () => void;
  onSessionSynced: () => void;
}

type AdminView = 'users' | 'requests' | 'activities' | 'user-detail' | 'create-user';
type InspectApp = null | 'bank' | 'nutium';

const ALL_REQUEST_STATUSES: DocRequestStatus[] = [
  'Em análise',
  'Atendida (concedida)',
  'Atendida (Não consedida em totalidade)',
  'Rejeitada',
];

function getStatusBadgeClass(status: DocRequestStatus): string {
  switch (status) {
    case 'Atendida (concedida)':
      return 'docs-protocol-badge--granted';
    case 'Atendida (Não consedida em totalidade)':
      return 'docs-protocol-badge--partial';
    case 'Rejeitada':
      return 'docs-protocol-badge--rejected';
    default:
      return 'docs-protocol-badge--pending';
  }
}

export function AdminPanelScreen({ onClose, onSessionSynced }: AdminPanelScreenProps) {
  const [view, setView] = useState<AdminView>('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<ManagedUser[]>(() => loadManagedUsers());
  const [requests, setRequests] = useState<DocChangeRequest[]>(() => loadAllDocRequests());
  const [activities, setActivities] = useState<ActivityLogEntry[]>(() => loadActivityLog());
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [inspectApp, setInspectApp] = useState<InspectApp>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(() => getCloudSyncStatus());
  const [cloudError, setCloudError] = useState<string | null>(() => getLastCloudSyncError());
  const [isManualSyncing, setIsManualSyncing] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [reqFieldSelections, setReqFieldSelections] = useState<
    Record<string, ProposedChangeField[]>
  >({});

  // Create Nutium / User Account form state
  const [newFullName, setNewFullName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newBirthDate, setNewBirthDate] = useState('2000-01-01');
  const [newPin, setNewPin] = useState('1234');
  const [newRole, setNewRole] = useState('');

  // Editable drafts for selected user
  const [draftName, setDraftName] = useState('');
  const [draftHandle, setDraftHandle] = useState('');
  const [draftBirthDate, setDraftBirthDate] = useState('');
  const [draftPin, setDraftPin] = useState('');
  const [draftFirstYear, setDraftFirstYear] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftRole, setDraftRole] = useState('');

  function refreshAll() {
    setUsers(loadManagedUsers());
    setRequests(loadAllDocRequests());
    setActivities(loadActivityLog());
    onSessionSynced();
  }

  // Keep ADM panel synced in real time with Cloud Firestore (new requests, users, activities)
  useEffect(() => {
    const handleCloudSync = () => {
      setUsers(loadManagedUsers());
      setRequests(loadAllDocRequests());
      setActivities(loadActivityLog());
      setCloudError(getLastCloudSyncError());
    };
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
    const unsubStatus = subscribeCloudSyncStatus((st) => {
      setCloudStatus(st);
      setCloudError(getLastCloudSyncError());
    });
    return () => {
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, handleCloudSync);
      unsubStatus();
    };
  }, []);

  async function handleForceCloudSync() {
    if (isManualSyncing) return;
    setIsManualSyncing(true);
    const res = await fetchCitizensFromFirestore(true);
    setIsManualSyncing(false);
    setCloudError(getLastCloudSyncError());
    if (res) {
      refreshAll();
      showToast(`Nuvem sincronizada (${res.length} contas).`);
    } else {
      showToast(
        `Falha ao conectar na nuvem: ${getLastCloudSyncError() || 'verifique a internet/Firebase'}.`,
      );
    }
  }

  function showToast(msg: string) {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast(null), 2400);
  }

  function openUserDetail(user: ManagedUser) {
    setSelectedUserId(user.id);
    setConfirmDeleteUserId(null);
    setDraftName(user.fullName);
    setDraftHandle(user.nutiumUsername);
    setDraftBirthDate(user.birthDate);
    setDraftPin(user.pin);
    setDraftFirstYear(user.firstTraditionYear);
    setDraftPhone(user.phoneNumber || '');
    setDraftRole(user.role || '');
    setView('user-detail');
  }

  const selectedUser = users.find((u) => u.id === selectedUserId) ?? null;
  const activeAdmSession = loadSession();
  const isViewingSelf = Boolean(
    selectedUser &&
      activeAdmSession &&
      (activeAdmSession.userId === selectedUser.id ||
        `user-${activeAdmSession.createdAt}` === selectedUser.id),
  );

  function applyUserUpdate(
    userId: string,
    updates: Parameters<typeof updateManagedUser>[1],
    logMsg?: string,
  ) {
    const nextUsers = updateManagedUser(userId, updates);
    setUsers(nextUsers);
    if (logMsg) {
      logActivity('ADM Nacional', 'adm', logMsg);
      setActivities(loadActivityLog());
    }
    onSessionSynced();
  }

  function handleSaveUserFields() {
    if (!selectedUser || !draftName.trim()) return;
    const cleanFirstYear = draftFirstYear.replace(/\D/g, '').slice(0, 4);
    if (cleanFirstYear && (cleanFirstYear.length < 4 || Number(cleanFirstYear) < MIN_TRADITION_YEAR)) {
      showToast(`O primeiro ano na Tradição não pode ser anterior a ${MIN_TRADITION_YEAR}.`);
      return;
    }
    applyUserUpdate(
      selectedUser.id,
      {
        fullName: draftName.trim(),
        nutiumUsername: draftHandle.trim() || selectedUser.nutiumUsername,
        birthDate: draftBirthDate,
        pin: draftPin.replace(/\D/g, '').slice(0, 4),
        firstTraditionYear: cleanFirstYear,
        phoneNumber: draftPhone.trim() || undefined,
        role: draftRole.trim() || 'Nenhum declarado',
      },
      `Editou dados oficiais/cargo de ${draftName.trim()}.`,
    );
    showToast('Dados do usuário atualizados.');
  }

  async function handleConfirmPermanentDelete(user: ManagedUser) {
    if (isDeletingUser) return;
    setIsDeletingUser(true);
    const { users: nextUsers, cloudPromise } = deleteManagedUserPermanently(user.id);
    setUsers(nextUsers);
    logActivity(
      'ADM Nacional',
      'adm',
      `Deletou permanentemente a conta de ${user.fullName}.`,
    );
    setActivities(loadActivityLog());
    const result = await cloudPromise;
    setIsDeletingUser(false);
    setConfirmDeleteUserId(null);
    setSelectedUserId(null);
    setView('users');
    onSessionSynced();
    if (result.ok) {
      showToast(`Conta de ${user.fullName} deletada permanentemente.`);
    } else {
      showToast(
        `Removido localmente, mas houve erro na nuvem: ${result.error || 'verifique a conexão'}.`,
      );
    }
  }

  function handleToggleRestrictedApp(appId: AppId) {
    if (!selectedUser) return;
    const current = selectedUser.restrictedApps || [];
    const exists = current.includes(appId);
    const next = exists ? current.filter((id) => id !== appId) : [...current, appId];
    applyUserUpdate(
      selectedUser.id,
      { restrictedApps: next },
      exists
        ? `Liberou acesso de ${selectedUser.fullName} ao app ${ALL_APPS[appId].label.replace('\n', ' ')}.`
        : `Restringiu acesso de ${selectedUser.fullName} ao app ${ALL_APPS[appId].label.replace('\n', ' ')}.`,
    );
  }

  function handleChangeRequestStatus(requestId: string, newStatus: DocRequestStatus) {
    const nextReqs = updateDocRequestStatus(requestId, newStatus);
    setRequests(nextReqs);
    refreshAll();
    showToast(`Status alterado para "${newStatus}".`);
  }

  function getSelectedFieldsForRequest(req: DocChangeRequest): ProposedChangeField[] {
    if (reqFieldSelections[req.id]) return reqFieldSelections[req.id];
    return req.approvedFields ?? [];
  }

  function handleToggleRequestField(req: DocChangeRequest, field: ProposedChangeField) {
    const current = getSelectedFieldsForRequest(req);
    const exists = current.includes(field);
    const next = exists ? current.filter((f) => f !== field) : [...current, field];
    setReqFieldSelections((prev) => ({ ...prev, [req.id]: next }));
  }

  function handleConfirmProposedFields(req: DocChangeRequest) {
    const selected = getSelectedFieldsForRequest(req);
    const { requests: nextReqs, status } = resolveProposedChangesRequest(req.id, selected);
    setRequests(nextReqs);
    refreshAll();
    showToast(`Protocolo ${req.protocol}: ${status}.`);
  }

  function handleCreateAccount() {
    if (!newFullName.trim()) return;
    const created = createManagedUser({
      fullName: newFullName,
      nutiumUsername: newHandle,
      birthDate: newBirthDate,
      pin: newPin,
      role: newRole,
    });
    setNewFullName('');
    setNewHandle('');
    setNewRole('');
    refreshAll();
    openUserDetail(created);
    showToast('Conta criada com sucesso.');
  }

  // Inspecting user's Bank in ADM Mode
  if (inspectApp === 'bank' && selectedUser) {
    return (
      <BankScreen
        adminMode
        isFrozen={selectedUser.bankFrozen}
        initialBalance={selectedUser.bankBalance}
        initialTransactions={selectedUser.bankTransactions ?? []}
        userProfile={{
          fullName: selectedUser.fullName,
          photoUrl: selectedUser.photoUrl,
          accountStatus: selectedUser.bankFrozen
            ? 'Congelada'
            : selectedUser.registrationNumber
              ? 'Ativa'
              : 'Pendente',
          phoneNumber: selectedUser.phoneNumber,
          nr: selectedUser.registrationNumber,
        }}
        onToggleFreeze={(frozen) => {
          applyUserUpdate(
            selectedUser.id,
            { bankFrozen: frozen },
            frozen
              ? `Congelou a conta bancária de ${selectedUser.fullName}.`
              : `Descongelou a conta bancária de ${selectedUser.fullName}.`,
          );
        }}
        onAdjustBalance={async (newBalance, entry) => {
          const prevTxs = selectedUser.bankTransactions ?? [];
          const nextTxs = entry ? [entry, ...prevTxs] : prevTxs;
          applyUserUpdate(
            selectedUser.id,
            { bankBalance: newBalance, bankTransactions: nextTxs, skipCloudPatch: true },
            entry
              ? `Ajustou saldo bancário de ${selectedUser.fullName} para S$ ${newBalance.toFixed(2)} (${entry.type === 'received' ? 'entrada' : 'saída'} de S$ ${entry.amount.toFixed(2)}).`
              : `Ajustou saldo bancário de ${selectedUser.fullName} para S$ ${newBalance.toFixed(2)}.`,
          );
          const result = await setCitizenBankBalanceInFirestore({
            citizenId: selectedUser.id,
            newBalance,
            entry,
            fallbackTransactions: nextTxs,
          });
          setCloudError(getLastCloudSyncError());
          return result;
        }}
        onClose={() => {
          setInspectApp(null);
          refreshAll();
        }}
      />
    );
  }

  // Inspecting user's Nutium in ADM Mode
  if (inspectApp === 'nutium' && selectedUser) {
    return (
      <NutiumScreen
        adminMode
        targetUserId={selectedUser.id}
        userName={selectedUser.nutiumUsername || selectedUser.fullName}
        phoneNumber={selectedUser.phoneNumber}
        isAccountSuspended={selectedUser.nutiumSuspended}
        isChatSuspended={selectedUser.nutiumChatSuspended}
        isPostingSuspended={selectedUser.nutiumPostingSuspended}
        onUpdateModeration={(updates) => {
          const actions: string[] = [];
          if (updates.nutiumSuspended !== undefined) {
            actions.push(updates.nutiumSuspended ? 'suspendeu conta' : 'reativou conta');
          }
          if (updates.nutiumChatSuspended !== undefined) {
            actions.push(updates.nutiumChatSuspended ? 'suspendeu chat' : 'liberou chat');
          }
          if (updates.nutiumPostingSuspended !== undefined) {
            actions.push(
              updates.nutiumPostingSuspended
                ? 'suspendeu publicados/destaques'
                : 'liberou publicados/destaques',
            );
          }
          applyUserUpdate(
            selectedUser.id,
            updates,
            `No Nutium de ${selectedUser.fullName}: ${actions.join(', ')}.`,
          );
        }}
        onClose={() => {
          setInspectApp(null);
          refreshAll();
        }}
      />
    );
  }

  const openRequestsCount = requests.filter((r) => r.status === 'Em análise').length;
  // Sorted oldest to newest (da mais antiga para a mais nova em baixo)
  const sortedRequestsOldestFirst = [...requests].sort((a, b) => a.createdAt - b.createdAt);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    if (!normalizedQuery) return true;
    return (
      u.fullName.toLowerCase().includes(normalizedQuery) ||
      u.nutiumUsername.toLowerCase().includes(normalizedQuery) ||
      (u.registrationNumber || '').toLowerCase().includes(normalizedQuery) ||
      (u.phoneNumber || '').toLowerCase().includes(normalizedQuery) ||
      (u.role || '').toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <main className="adm-screen" aria-label="Painel ADM Nacional">
      {/* Top Header: Left Exit | Center Search Bar | Right Requests Queue Button */}
      <header className="adm-header">
        <button
          type="button"
          className="adm-header-btn"
          onClick={() => {
            if (view === 'user-detail' || view === 'create-user') {
              setView('users');
            } else {
              onClose();
            }
          }}
          aria-label={view === 'users' ? 'Sair do ADM Nacional' : 'Voltar para lista de usuários'}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M19 12H5M5 12L11 6M5 12L11 18"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <input
          type="search"
          className="adm-search-input"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (view !== 'users') setView('users');
          }}
          placeholder="Pesquisar usuário, NR ou cargo..."
          aria-label="Pesquisar usuário"
        />

        <button
          type="button"
          className={`adm-header-btn adm-header-req-btn ${
            view === 'requests' ? 'adm-header-btn--active' : ''
          }`}
          onClick={() => setView(view === 'requests' ? 'users' : 'requests')}
          aria-label="Ver solicitações (mais antiga para mais nova)"
          title="Solicitações"
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M18 8.5A6 6 0 0 0 6 8.5C6 15 3.5 16.8 3.5 16.8H20.5C20.5 16.8 18 15 18 8.5Z"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M10.2 20.2A2 2 0 0 0 13.8 20.2"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
          {openRequestsCount > 0 && <span className="adm-req-badge">{openRequestsCount}</span>}
        </button>
      </header>

      {/* Secondary Navigation Strip */}
      <nav className="adm-subnav" aria-label="Seções do ADM Nacional">
        <button
          type="button"
          className={`adm-subnav-btn ${view === 'users' || view === 'user-detail' ? 'adm-subnav-btn--active' : ''}`}
          onClick={() => {
            setUsers(loadManagedUsers());
            setView('users');
          }}
        >
          Usuários ({users.length})
        </button>
        <button
          type="button"
          className={`adm-subnav-btn ${view === 'requests' ? 'adm-subnav-btn--active' : ''}`}
          onClick={() => setView('requests')}
        >
          Solicitações ({openRequestsCount})
        </button>
        <button
          type="button"
          className={`adm-subnav-btn ${view === 'activities' ? 'adm-subnav-btn--active' : ''}`}
          onClick={() => {
            setActivities(loadActivityLog());
            setView('activities');
          }}
        >
          Atividades
        </button>
        <button
          type="button"
          className={`adm-subnav-btn ${view === 'create-user' ? 'adm-subnav-btn--active' : ''}`}
          onClick={() => setView('create-user')}
        >
          + Conta
        </button>
      </nav>

      {saveToast && (
        <div className="adm-toast" role="status">
          {saveToast}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '6px 14px',
          fontSize: '11.5px',
          background:
            cloudStatus === 'connected'
              ? 'rgba(16, 185, 129, 0.14)'
              : cloudStatus === 'permission-denied' || cloudStatus === 'error'
                ? 'rgba(239, 68, 68, 0.18)'
                : 'rgba(255, 255, 255, 0.1)',
          color: '#FFFFFF',
          borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {cloudStatus === 'connected'
            ? '● Nuvem conectada (ao vivo)'
            : cloudStatus === 'permission-denied'
              ? `● Permissão negada no Firestore${cloudError ? `: ${cloudError}` : ''}`
              : cloudStatus === 'error'
                ? `● Erro na nuvem${cloudError ? `: ${cloudError}` : ''}`
                : '● Conectando à nuvem...'}
        </span>
        <button
          type="button"
          onClick={() => void handleForceCloudSync()}
          disabled={isManualSyncing}
          style={{
            flexShrink: 0,
            padding: '3px 9px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.35)',
            background: 'rgba(255,255,255,0.12)',
            color: '#FFFFFF',
            fontSize: '11px',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {isManualSyncing ? 'Sincronizando...' : 'Sincronizar'}
        </button>
      </div>

      <div className="adm-body">
        {/* VIEW: Users Cards List */}
        {view === 'users' && (
          <section className="adm-users-list" aria-label="Lista de usuários">
            {filteredUsers.length === 0 ? (
              <p className="adm-empty-text">Nenhum usuário encontrado.</p>
            ) : (
              filteredUsers.map((user) => {
                const openCount = requests.filter(
                  (r) => r.userId === user.id && r.status === 'Em análise',
                ).length;

                return (
                  <button
                    key={user.id}
                    type="button"
                    className="adm-user-card"
                    onClick={() => openUserDetail(user)}
                  >
                    <div className="adm-user-avatar">
                      {user.photoUrl ? (
                        <img src={user.photoUrl} alt="" className="profile-photo-img" />
                      ) : (
                        <NavUserIcon />
                      )}
                    </div>

                    <div className="adm-user-info">
                      <div className="adm-user-name-row">
                        <span className="adm-user-name">{user.fullName}</span>
                        {user.isAdmin && <span className="adm-tag adm-tag--adm">ADM</span>}
                        {user.nutiumSuspended && (
                          <span className="adm-tag adm-tag--danger">Suspenso</span>
                        )}
                      </div>
                      <p className="adm-user-meta">
                        Nascimento: <strong>{formatBirthDateDisplay(user.birthDate)}</strong> •
                        Senha: <strong>{user.pin || '—'}</strong>
                      </p>
                      <p className="adm-user-meta">
                        Cargo: <strong>{user.role || 'Nenhum declarado'}</strong>
                      </p>
                      <p className="adm-user-meta">
                        Solicitações em aberto: <strong>{openCount}</strong>
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </section>
        )}

        {/* VIEW: All Requests (Oldest -> Newest) */}
        {view === 'requests' && (
          <section className="adm-requests-list" aria-label="Solicitações em ordem cronológica">
            <h2 className="adm-section-title">
              Solicitações (mais antiga → mais nova)
            </h2>
            {sortedRequestsOldestFirst.length === 0 ? (
              <p className="adm-empty-text">Nenhuma solicitação registrada.</p>
            ) : (
              sortedRequestsOldestFirst.map((req) => {
                const pc = req.proposedChanges;
                const hasProposedFields = Boolean(pc && (pc.fullName || pc.birthDate || pc.photoUrl));
                const selectedFields = getSelectedFieldsForRequest(req);

                return (
                  <article key={req.id} className="adm-request-card">
                    <div className="adm-request-head">
                      <span className="adm-request-protocol">
                        Protocolo – {req.protocol}
                      </span>
                      <span className={`docs-protocol-badge ${getStatusBadgeClass(req.status)}`}>
                        {req.status}
                      </span>
                    </div>
                    <p className="adm-request-author">
                      Usuário: <strong>{req.userName}</strong> •{' '}
                      {new Date(req.createdAt).toLocaleString('pt-BR')}
                    </p>
                    <p className="adm-request-desc">{req.description}</p>

                    {hasProposedFields && pc ? (
                      <div className="adm-proposed-approval">
                        <p className="adm-proposed-hint">
                          Selecione os itens liberados para aplicação:
                        </p>

                        <div className="adm-proposed-list">
                          {pc.fullName && (
                            <button
                              type="button"
                              className={`adm-proposed-item ${
                                selectedFields.includes('fullName')
                                  ? 'adm-proposed-item--selected'
                                  : ''
                              }`}
                              onClick={() => handleToggleRequestField(req, 'fullName')}
                            >
                              <span className="adm-proposed-check" aria-hidden="true">
                                {selectedFields.includes('fullName') ? '✓' : ''}
                              </span>
                              <span className="adm-proposed-text">
                                <strong>Nome completo:</strong> {pc.fullName}
                              </span>
                            </button>
                          )}

                          {pc.birthDate && (
                            <button
                              type="button"
                              className={`adm-proposed-item ${
                                selectedFields.includes('birthDate')
                                  ? 'adm-proposed-item--selected'
                                  : ''
                              }`}
                              onClick={() => handleToggleRequestField(req, 'birthDate')}
                            >
                              <span className="adm-proposed-check" aria-hidden="true">
                                {selectedFields.includes('birthDate') ? '✓' : ''}
                              </span>
                              <span className="adm-proposed-text">
                                <strong>Data de nascimento:</strong>{' '}
                                {formatBirthDateDisplay(pc.birthDate)}
                              </span>
                            </button>
                          )}

                          {pc.photoUrl && (
                            <button
                              type="button"
                              className={`adm-proposed-item ${
                                selectedFields.includes('photoUrl')
                                  ? 'adm-proposed-item--selected'
                                  : ''
                              }`}
                              onClick={() => handleToggleRequestField(req, 'photoUrl')}
                            >
                              <span className="adm-proposed-check" aria-hidden="true">
                                {selectedFields.includes('photoUrl') ? '✓' : ''}
                              </span>
                              <img
                                src={pc.photoUrl}
                                alt="Nova foto proposta"
                                className="adm-proposed-thumb"
                              />
                              <span className="adm-proposed-text">
                                <strong>Foto de Perfil/Registro</strong>
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="adm-proposed-actions">
                          <button
                            type="button"
                            className="adm-primary-btn adm-proposed-confirm-btn"
                            onClick={() => handleConfirmProposedFields(req)}
                          >
                            {selectedFields.length === 0
                              ? 'Rejeitar solicitação'
                              : 'Confirmar liberação'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="adm-status-actions">
                        {ALL_REQUEST_STATUSES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={`adm-status-btn ${
                              req.status === st ? 'adm-status-btn--active' : ''
                            }`}
                            onClick={() => handleChangeRequestStatus(req.id, st)}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* VIEW: Activity Log */}
        {view === 'activities' && (
          <section className="adm-activities-list" aria-label="Registro de atividades">
            <h2 className="adm-section-title">Atividades da Plataforma</h2>
            {activities.length === 0 ? (
              <p className="adm-empty-text">Nenhuma atividade registrada ainda.</p>
            ) : (
              activities.map((entry) => (
                <div key={entry.id} className="adm-activity-item">
                  <div className="adm-activity-top">
                    <span className="adm-activity-actor">{entry.actorName}</span>
                    <span className="adm-activity-time">
                      {new Date(entry.timestamp).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <p className="adm-activity-summary">{entry.summary}</p>
                </div>
              ))
            )}
          </section>
        )}

        {/* VIEW: Create Nutium / User Account */}
        {view === 'create-user' && (
          <section className="adm-detail-card" aria-label="Criar nova conta Nutium">
            <h2 className="adm-section-title">Criar nova conta (Traditio / Nutium)</h2>
            <div className="adm-form-grid">
              <label className="adm-field">
                <span>Nome completo</span>
                <input
                  type="text"
                  className="adm-input"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Nome do usuário"
                />
              </label>
              <label className="adm-field">
                <span>Usuário Nutium (até 16 caracteres)</span>
                <input
                  type="text"
                  maxLength={16}
                  className="adm-input"
                  value={newHandle}
                  onChange={(e) => setNewHandle(e.target.value.replace(/\s+/g, ''))}
                  placeholder="Ex: MariaSilva"
                />
              </label>
              <label className="adm-field">
                <span>Data de nascimento</span>
                <input
                  type="date"
                  className="adm-input"
                  value={newBirthDate}
                  onChange={(e) => setNewBirthDate(e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span>Senha (4 dígitos)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className="adm-input"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              </label>
              <label className="adm-field">
                <span>Cargo inicial</span>
                <input
                  type="text"
                  className="adm-input"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Ex: Ministro, Cidadão..."
                />
              </label>
            </div>
            <button
              type="button"
              className="adm-primary-btn"
              onClick={handleCreateAccount}
              disabled={!newFullName.trim()}
            >
              Criar conta
            </button>
          </section>
        )}

        {/* VIEW: User Detail Inspector */}
        {view === 'user-detail' && selectedUser && (
          <section className="adm-detail-wrap" aria-label={`Detalhes de ${selectedUser.fullName}`}>
            {/* App Inspection Launchers (Nutium & Banco) */}
            <div className="adm-app-launch-row">
              <button
                type="button"
                className="adm-app-btn adm-app-btn--nutium"
                onClick={() => setInspectApp('nutium')}
              >
                Abrir Nutium
              </button>
              <button
                type="button"
                className="adm-app-btn adm-app-btn--bank"
                onClick={() => setInspectApp('bank')}
              >
                Abrir Banco
              </button>
            </div>

            {/* Editable Profile, Documentation & Nutium Data */}
            <div className="adm-detail-card">
              <h2 className="adm-section-title">Dados Gerais, Perfil e Cargo</h2>
              <div className="adm-form-grid">
                <label className="adm-field">
                  <span>Nome completo</span>
                  <input
                    type="text"
                    className="adm-input"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Usuário Nutium</span>
                  <input
                    type="text"
                    maxLength={16}
                    className="adm-input"
                    value={draftHandle}
                    onChange={(e) => setDraftHandle(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Data de nascimento</span>
                  <input
                    type="date"
                    className="adm-input"
                    value={draftBirthDate}
                    onChange={(e) => setDraftBirthDate(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Senha (4 dígitos)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="adm-input"
                    value={draftPin}
                    onChange={(e) => setDraftPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                </label>
                <label className="adm-field">
                  <span>Primeiro ano na Tradição</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="adm-input"
                    value={draftFirstYear}
                    placeholder={`${MIN_TRADITION_YEAR}–${new Date().getFullYear()}`}
                    onChange={(e) =>
                      setDraftFirstYear(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                  />
                </label>
                <label className="adm-field">
                  <span>Telefone</span>
                  <input
                    type="text"
                    className="adm-input"
                    value={draftPhone}
                    onChange={(e) => setDraftPhone(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Cargo / Ocupação</span>
                  <input
                    type="text"
                    className="adm-input"
                    value={draftRole}
                    onChange={(e) => setDraftRole(e.target.value)}
                    placeholder="Atribuir ou editar cargo..."
                  />
                </label>
              </div>
              <p className="adm-readonly-meta">
                NR: <strong>{selectedUser.registrationNumber || '(Não possui)'}</strong> • Saldo
                Bancário: <strong>S$ {selectedUser.bankBalance.toFixed(2)}</strong>
              </p>
              <button type="button" className="adm-primary-btn" onClick={handleSaveUserFields}>
                Salvar alterações de dados
              </button>
            </div>

            {/* Citizenship, Political Permission & Admin Privilege */}
            <div className="adm-detail-card">
              <h2 className="adm-section-title">Cidadania, Política e Privilégios</h2>
              <div className="adm-toggle-grid">
                <button
                  type="button"
                  className={`adm-toggle-btn ${
                    selectedUser.registrationNumber ? 'adm-toggle-btn--danger' : 'adm-toggle-btn--ok'
                  }`}
                  onClick={() => {
                    if (selectedUser.registrationNumber) {
                      applyUserUpdate(
                        selectedUser.id,
                        { revokeCitizenship: true },
                        `Revogou a cidadania de ${selectedUser.fullName}.`,
                      );
                    } else {
                      applyUserUpdate(
                        selectedUser.id,
                        { grantCitizenship: true },
                        `Concedeu cidadania a ${selectedUser.fullName}.`,
                      );
                    }
                  }}
                >
                  {selectedUser.registrationNumber ? 'Revogar cidadania' : 'Conceder cidadania'}
                </button>

                <button
                  type="button"
                  className={`adm-toggle-btn ${
                    selectedUser.politicalPermission ? 'adm-toggle-btn--danger' : 'adm-toggle-btn--ok'
                  }`}
                  onClick={() =>
                    applyUserUpdate(
                      selectedUser.id,
                      { politicalPermission: !selectedUser.politicalPermission },
                      selectedUser.politicalPermission
                        ? `Suspendeu permissão política de ${selectedUser.fullName}.`
                        : `Restaurou permissão política de ${selectedUser.fullName}.`,
                    )
                  }
                >
                  {selectedUser.politicalPermission
                    ? 'Suspender permissão política'
                    : 'Liberar permissão política'}
                </button>

                <button
                  type="button"
                  className={`adm-toggle-btn ${selectedUser.isAdmin ? 'adm-toggle-btn--ok' : ''}`}
                  disabled={isViewingSelf && selectedUser.isAdmin}
                  title={
                    isViewingSelf && selectedUser.isAdmin
                      ? 'Um ADM não pode remover suas próprias permissões de ADM.'
                      : undefined
                  }
                  onClick={() => {
                    if (isViewingSelf && selectedUser.isAdmin) {
                      showToast('Você não pode remover suas próprias permissões de ADM.');
                      return;
                    }
                    applyUserUpdate(
                      selectedUser.id,
                      { isAdmin: !selectedUser.isAdmin },
                      selectedUser.isAdmin
                        ? `Removeu privilégio ADM Nacional de ${selectedUser.fullName}.`
                        : `Concedeu privilégio ADM Nacional a ${selectedUser.fullName}.`,
                    );
                  }}
                >
                  {isViewingSelf && selectedUser.isAdmin
                    ? 'ADM Nacional (sua conta)'
                    : selectedUser.isAdmin
                      ? 'Remover ADM Nacional'
                      : 'Tornar ADM Nacional'}
                </button>
              </div>
            </div>

            {/* App Access Restrictions */}
            <div className="adm-detail-card">
              <h2 className="adm-section-title">Restrição de Aplicativos</h2>
              <p className="adm-hint">Toque para restringir (vermelho) ou liberar acesso:</p>
              <div className="adm-app-chips">
                {ALL_APP_IDS.map((appId) => {
                  const restricted = selectedUser.restrictedApps.includes(appId);
                  return (
                    <button
                      key={appId}
                      type="button"
                      className={`adm-app-chip ${restricted ? 'adm-app-chip--blocked' : ''}`}
                      onClick={() => handleToggleRestrictedApp(appId)}
                    >
                      {ALL_APPS[appId].label.replace('\n', ' ')}
                      {restricted ? ' (Bloqueado)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Permanent Account Deletion */}
            {!isViewingSelf &&
              !isMasterAdminCredentials(selectedUser.fullName, selectedUser.pin || '') && (
              <div
                className="adm-detail-card"
                style={{ borderColor: 'rgba(239, 68, 68, 0.45)' }}
              >
                <h2 className="adm-section-title" style={{ color: '#FCA5A5' }}>
                  Exclusão Permanente
                </h2>
                <p className="adm-hint">
                  Remove definitivamente a conta, saldo e cadastro deste usuário do banco de dados.
                  Ele será desconectado imediatamente e precisará refazer todo o cadastro para
                  acessar o Traditio novamente.
                </p>

                {confirmDeleteUserId === selectedUser.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '13px',
                        fontWeight: 600,
                        color: '#FECACA',
                      }}
                    >
                      Confirmar exclusão permanente de &ldquo;{selectedUser.fullName}&rdquo;? Esta
                      ação não pode ser desfeita.
                    </p>
                    <div className="adm-toggle-grid">
                      <button
                        type="button"
                        className="adm-toggle-btn adm-toggle-btn--danger"
                        disabled={isDeletingUser}
                        onClick={() => void handleConfirmPermanentDelete(selectedUser)}
                      >
                        {isDeletingUser ? 'Deletando...' : 'Sim, deletar permanentemente'}
                      </button>
                      <button
                        type="button"
                        className="adm-toggle-btn"
                        disabled={isDeletingUser}
                        onClick={() => setConfirmDeleteUserId(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="adm-toggle-btn adm-toggle-btn--danger"
                    style={{ width: '100%', marginTop: '10px' }}
                    onClick={() => setConfirmDeleteUserId(selectedUser.id)}
                  >
                    Deletar usuário permanentemente
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
