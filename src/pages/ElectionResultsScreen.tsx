import { useEffect, useState } from 'react';
import { ParliamentAvatarSvg } from '../components/ParliamentAvatars';
import { logActivity } from '../utils/adminStore';
import { TRADITIO_CLOUD_SYNC_EVENT } from '../services/traditioFirestore';
import {
  setElectionsClosedByAdmin,
  syncElectedRolesFromCurrentResults,
  type CandidateResultEntry,
  type ComputedElectionResults,
  type DemographicBreakdown,
  type NullVotesSummary,
  type VoterAttendanceEntry,
} from '../utils/electionsStore';

interface ElectionResultsScreenProps {
  currentUserName?: string;
  isAdmin?: boolean;
  onClose: () => void;
}

function ResultsCloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 6L18 18M18 6L6 18"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ResultsSmallBoxIcon() {
  return (
    <svg width="32" height="30" viewBox="0 0 36 34" fill="none" aria-hidden="true">
      <rect
        x="11"
        y="3"
        width="14"
        height="13"
        rx="2"
        fill="#FFFFFF"
        stroke="#1A2D54"
        strokeWidth="1.5"
      />
      <path
        d="M15 9.5L17.2 11.7L21.5 7.2"
        stroke="#1E3A8A"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 17L9 13H27L31 17H5Z"
        fill="#7DD3C0"
        stroke="#1A2D54"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect
        x="5"
        y="17"
        width="26"
        height="14"
        rx="2.5"
        fill="#F8D77E"
        stroke="#1A2D54"
        strokeWidth="1.5"
      />
      <rect x="11" y="15.5" width="14" height="2" rx="1" fill="#1A2D54" />
    </svg>
  );
}

function ResultsHeroBoxIcon() {
  return (
    <svg width="64" height="62" viewBox="0 0 88 86" fill="none" aria-hidden="true">
      <g transform="rotate(14 48 22)">
        <rect
          x="33"
          y="7"
          width="28"
          height="32"
          rx="3"
          fill="#FFFFFF"
          stroke="#182C54"
          strokeWidth="2.8"
        />
        <path
          d="M41 21L45.5 25.5L54 16.5"
          stroke="#182C54"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M12 40L21 31H67L76 40H12Z"
        fill="#DCE9FA"
        stroke="#182C54"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <rect
        x="11"
        y="40"
        width="66"
        height="9"
        rx="2"
        fill="#53BFA5"
        stroke="#182C54"
        strokeWidth="2.8"
      />
      <rect x="29" y="34" width="30" height="3.2" rx="1.6" fill="#182C54" />
      <rect
        x="14"
        y="49"
        width="60"
        height="30"
        rx="4"
        fill="#F8D88A"
        stroke="#182C54"
        strokeWidth="2.8"
      />
      <path
        d="M44 54.5L46.9 60.4L53.4 61.3L48.7 65.9L49.8 72.3L44 69.3L38.2 72.3L39.3 65.9L34.6 61.3L41.1 60.4L44 54.5Z"
        fill="#F4B63D"
        stroke="#182C54"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DropdownTriangleIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      className={`results-triangle-svg ${open ? 'results-triangle-svg--open' : ''}`}
      aria-hidden="true"
    >
      <path d="M4.5 7L10 13.5L15.5 7H4.5Z" fill="#1A3578" />
    </svg>
  );
}

function formatVotesLabel(votes: number): string {
  return `${votes} ${votes === 1 ? 'VOTO' : 'VOTOS'}`;
}

function barColorClass(rankIndex: number): string {
  if (rankIndex === 0) return 'results-bar-fill--blue';
  if (rankIndex === 1) return 'results-bar-fill--green';
  return 'results-bar-fill--red';
}

function CandidateBarRow({
  candidate,
  rankIndex,
}: {
  candidate: CandidateResultEntry;
  rankIndex: number;
}) {
  return (
    <div className="results-row">
      <div className="results-avatar">
        {candidate.photoUrl ? (
          <img
            src={candidate.photoUrl}
            alt={candidate.fullName}
            className="results-avatar-photo"
          />
        ) : (
          <ParliamentAvatarSvg avatarId={candidate.avatarId} size={50} />
        )}
      </div>

      <div className="results-row-center">
        <div className="results-name-line">
          <span className="results-candidate-name">{candidate.fullName.toUpperCase()}</span>
          <span className="results-party-pill">{candidate.partyAcronym}</span>
          {candidate.electedRole && (
            <span className="results-elected-badge">ELEITO</span>
          )}
        </div>
        <div className="results-bar-track" aria-hidden="true">
          <div
            className={`results-bar-fill ${barColorClass(rankIndex)}`}
            style={{ width: candidate.votes > 0 ? `${Math.max(6, candidate.percent)}%` : '0%' }}
          />
        </div>
      </div>

      <div className="results-row-stats">
        <span className="results-stat-pct">{candidate.percent}% •</span>
        <span className="results-stat-votes">{formatVotesLabel(candidate.votes)}</span>
      </div>
    </div>
  );
}

function NullBarRow({ nulls }: { nulls: NullVotesSummary }) {
  return (
    <div className="results-row results-row--null">
      <span className="results-null-label">Nulos</span>
      <div className="results-row-center">
        <div className="results-bar-track" aria-hidden="true">
          <div
            className="results-bar-fill results-bar-fill--gray"
            style={{ width: nulls.votes > 0 ? `${Math.max(6, nulls.percent)}%` : '0%' }}
          />
        </div>
      </div>
      <div className="results-row-stats">
        <span className="results-stat-pct">{nulls.percent}% •</span>
        <span className="results-stat-votes">{formatVotesLabel(nulls.votes)}</span>
      </div>
    </div>
  );
}

function BreakdownChips({ breakdown }: { breakdown: DemographicBreakdown }) {
  return (
    <div className="results-breakdown-grid">
      <div className="results-breakdown-cell">
        <span className="results-breakdown-key">Sexo</span>
        <span className="results-breakdown-val">
          Masc: <strong>{breakdown.masculino}</strong> • Fem: <strong>{breakdown.feminino}</strong>
        </span>
      </div>
      <div className="results-breakdown-cell">
        <span className="results-breakdown-key">Idade (+30 anos)</span>
        <span className="results-breakdown-val">
          Sim: <strong>{breakdown.over30Yes}</strong> • Não: <strong>{breakdown.over30No}</strong>
        </span>
      </div>
      <div className="results-breakdown-cell">
        <span className="results-breakdown-key">+5000 Silvias</span>
        <span className="results-breakdown-val">
          Sim: <strong>{breakdown.silviasYes}</strong> • Não:{' '}
          <strong>{breakdown.silviasNo}</strong>
        </span>
      </div>
      <div className="results-breakdown-cell">
        <span className="results-breakdown-key">Já tinha certeza?</span>
        <span className="results-breakdown-val">
          Já decidiu: <strong>{breakdown.decidedYes}</strong> • Indeciso:{' '}
          <strong>{breakdown.decidedNo}</strong>
        </span>
      </div>
    </div>
  );
}

function SessionAnalyticsPanel({
  sessionLabel,
  isClosed,
  candidates,
  nulls,
  voters,
}: {
  sessionLabel: string;
  isClosed: boolean;
  candidates: CandidateResultEntry[];
  nulls: NullVotesSummary;
  voters: VoterAttendanceEntry[];
}) {
  if (!isClosed) {
    return (
      <div className="results-analytics-panel results-analytics-panel--locked">
        <p className="results-analytics-locked-text">
          A pesquisa anônima detalhada e a relação de votantes de <strong>{sessionLabel}</strong>{' '}
          serão liberadas assim que a sessão for encerrada pelo ADM ou matematicamente.
        </p>
      </div>
    );
  }

  return (
    <div className="results-analytics-panel">
      <div className="results-analytics-section">
        <h3 className="results-analytics-heading">PESQUISA ANÔNIMA POR CANDIDATO</h3>
        {candidates.length === 0 ? (
          <p className="results-empty-note">Nenhum candidato nesta sessão.</p>
        ) : (
          candidates.map((cand) => (
            <div key={cand.id} className="results-analytics-item">
              <div className="results-analytics-item-head">
                <span className="results-analytics-item-name">
                  {cand.fullName.toUpperCase()} ({cand.partyAcronym})
                </span>
                <span className="results-analytics-item-count">
                  {formatVotesLabel(cand.votes)}
                </span>
              </div>
              <BreakdownChips breakdown={cand.breakdown} />
            </div>
          ))
        )}

        <div className="results-analytics-item">
          <div className="results-analytics-item-head">
            <span className="results-analytics-item-name">VOTOS NULOS</span>
            <span className="results-analytics-item-count">{formatVotesLabel(nulls.votes)}</span>
          </div>
          <BreakdownChips breakdown={nulls.breakdown} />
        </div>
      </div>

      <div className="results-analytics-divider" />

      <div className="results-analytics-section">
        <h3 className="results-analytics-heading">
          QUEM VOTOU NESTA SESSÃO ({voters.length})
        </h3>
        {voters.length === 0 ? (
          <p className="results-empty-note">Nenhum eleitor votou nesta sessão.</p>
        ) : (
          <ul className="results-voters-list">
            {voters.map((v) => (
              <li key={v.voterId} className="results-voter-chip">
                {v.voterName}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function ElectionResultsScreen({
  currentUserName,
  isAdmin = false,
  onClose,
}: ElectionResultsScreenProps) {
  const [results, setResults] = useState<ComputedElectionResults>(() =>
    syncElectedRolesFromCurrentResults(),
  );
  const [isPresDetailsOpen, setIsPresDetailsOpen] = useState(false);
  const [isParlDetailsOpen, setIsParlDetailsOpen] = useState(false);

  // Live results polling + cross-tab storage + Cloud Firestore sync listener
  useEffect(() => {
    const refresh = () => {
      setResults(syncElectedRolesFromCurrentResults());
    };
    window.addEventListener('storage', refresh);
    window.addEventListener(TRADITIO_CLOUD_SYNC_EVENT, refresh);
    const interval = window.setInterval(refresh, 3000);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(TRADITIO_CLOUD_SYNC_EVENT, refresh);
      window.clearInterval(interval);
    };
  }, []);

  function handleAdminCloseElection() {
    if (!isAdmin) return;
    setElectionsClosedByAdmin(true);
    const updated = syncElectedRolesFromCurrentResults();
    setResults(updated);
    logActivity(
      currentUserName || 'ADM Nacional',
      'adm',
      'Encerrou oficialmente as Eleições 2027 e homologou os eleitos.',
    );
  }

  const pmCandidate = results.parliament.candidates[0] ?? null;
  const otherParlCandidates = results.parliament.candidates.slice(1);
  const bothClosed = results.president.isClosed && results.parliament.isClosed;

  return (
    <main className="results-screen" aria-label="Resultados das Eleições 2027">
      <div className="results-scroll">
        <header className="results-top-bar">
          <button
            type="button"
            className="results-close-btn"
            onClick={onClose}
            aria-label="Voltar para Res Publica"
          >
            <ResultsCloseIcon />
          </button>

          <div className="results-brand-group">
            <span className="results-brand-text">RESULTADOS</span>
            <ResultsSmallBoxIcon />
          </div>
        </header>

        <section className="results-banner-card">
          <h1 className="results-banner-title">ELEIÇÕES 2027</h1>
          <ResultsHeroBoxIcon />
        </section>

        {/* Live / Closed status bar + ADM close button */}
        <div className="results-status-strip">
          <span
            className={`results-live-pill ${
              bothClosed ? 'results-live-pill--closed' : 'results-live-pill--live'
            }`}
          >
            <span className="results-live-dot" aria-hidden="true" />
            {bothClosed ? 'ELEIÇÃO ENCERRADA' : 'APURAÇÃO AO VIVO'}
          </span>

          {isAdmin && !results.closedByAdmin && (
            <button
              type="button"
              className="results-admin-close-btn"
              onClick={handleAdminCloseElection}
            >
              Encerrar Eleição
            </button>
          )}
        </div>

        {/* SECTION 1: PRESIDÊNCIA */}
        <section className="results-section" aria-label="Resultados para Presidência">
          <div className="results-section-header">
            <div className="results-section-title-group">
              <h2 className="results-section-title">PRESIDÊNCIA</h2>
              {results.president.isClosed && (
                <span className="results-session-tag">
                  {results.president.mathematicallyClosed && !results.closedByAdmin
                    ? 'Definida matematicamente'
                    : 'Encerrada'}
                </span>
              )}
            </div>
            <button
              type="button"
              className={`results-dropdown-btn ${
                isPresDetailsOpen ? 'results-dropdown-btn--open' : ''
              }`}
              onClick={() => setIsPresDetailsOpen((prev) => !prev)}
              aria-expanded={isPresDetailsOpen}
              aria-label="Ver pesquisa anônima e votantes da Presidência"
            >
              <DropdownTriangleIcon open={isPresDetailsOpen} />
            </button>
          </div>

          <div className="results-card">
            {results.president.candidates.length === 0 ? (
              <p className="results-empty-note">
                Nenhum candidato à Presidência cadastrado nos partidos.
              </p>
            ) : (
              results.president.candidates.map((cand, idx) => (
                <CandidateBarRow key={cand.id} candidate={cand} rankIndex={idx} />
              ))
            )}

            <NullBarRow nulls={results.president.nulls} />
          </div>

          {isPresDetailsOpen && (
            <SessionAnalyticsPanel
              sessionLabel="Presidência"
              isClosed={results.president.isClosed}
              candidates={results.president.candidates}
              nulls={results.president.nulls}
              voters={results.president.voters}
            />
          )}
        </section>

        {/* SECTION 2: PARLAMENTO */}
        <section className="results-section" aria-label="Resultados para Parlamento">
          <div className="results-section-header">
            <div className="results-section-title-group">
              <h2 className="results-section-title">PARLAMENTO</h2>
              {results.parliament.isClosed && (
                <span className="results-session-tag">
                  {results.parliament.mathematicallyClosed && !results.closedByAdmin
                    ? 'Definido matematicamente'
                    : 'Encerrado'}
                </span>
              )}
            </div>
            <button
              type="button"
              className={`results-dropdown-btn ${
                isParlDetailsOpen ? 'results-dropdown-btn--open' : ''
              }`}
              onClick={() => setIsParlDetailsOpen((prev) => !prev)}
              aria-expanded={isParlDetailsOpen}
              aria-label="Ver pesquisa anônima e votantes do Parlamento"
            >
              <DropdownTriangleIcon open={isParlDetailsOpen} />
            </button>
          </div>

          <div className="results-card">
            <span className="results-sub-heading">PRIMEIRO(A) MINISTRO(A)</span>
            {pmCandidate ? (
              <CandidateBarRow candidate={pmCandidate} rankIndex={0} />
            ) : (
              <p className="results-empty-note">Nenhum candidato ao Parlamento cadastrado.</p>
            )}

            <div className="results-card-divider" aria-hidden="true" />

            <span className="results-sub-heading">PARLAMENTARES</span>
            {otherParlCandidates.length === 0 ? (
              <p className="results-empty-note">Aguardando demais candidatos parlamentares.</p>
            ) : (
              otherParlCandidates.map((cand, idx) => (
                <CandidateBarRow key={cand.id} candidate={cand} rankIndex={idx + 1} />
              ))
            )}

            <NullBarRow nulls={results.parliament.nulls} />
          </div>

          {isParlDetailsOpen && (
            <SessionAnalyticsPanel
              sessionLabel="Parlamento"
              isClosed={results.parliament.isClosed}
              candidates={results.parliament.candidates}
              nulls={results.parliament.nulls}
              voters={results.parliament.voters}
            />
          )}
        </section>
      </div>
    </main>
  );
}
