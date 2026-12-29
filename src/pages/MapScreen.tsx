import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';

interface MapScreenProps {
  onClose: () => void;
}

type LocationCategory = 'parking' | 'terminal' | 'checkin' | 'destination';
type ParkingModality = 'standard' | 'premium' | 'edificio_garagem' | 'flex';

const PARKING_MODALITY_LABELS: Record<ParkingModality, string> = {
  standard: 'Standard',
  premium: 'Premium',
  edificio_garagem: 'Edifício Garagem',
  flex: 'Flex',
};

interface MapLocationPoint {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  category: LocationCategory;
  // Percentage coordinates on the 2000x926 GRU map image
  x: number;
  y: number;
  w?: number;
  h?: number;
  airlines?: string;
  estimatedTime: string;
  availableModalities?: ParkingModality[];
  parkingNotes?: string;
  routeSteps: string[];
  visualLandmarks: string[];
}

const MCDONALDS_COORDS = { x: 55.8, y: 40.5 };
const GOOGLE_MAPS_MCDONALDS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
  "MC Donald's, R. Interna do Aeroporto Internacional de Guarulhos, 33 - Aeroporto, Guarulhos - SP, 07155",
)}`;

const MAP_LOCATIONS: MapLocationPoint[] = [
  // ========================
  // ESTACIONAMENTOS (GRU / Indigo)
  // ========================
  {
    id: 'parking-t2',
    shortLabel: 'Estac. T2',
    title: 'Estacionamento Terminal 2',
    subtitle: 'GRU Airport / Indigo • Standard & Premium (mais próximo do McDonald’s)',
    category: 'parking',
    x: 49.0,
    y: 74.0,
    w: 31,
    h: 42,
    estimatedTime: '3 a 6 min a pé',
    availableModalities: ['standard', 'premium'],
    parkingNotes:
      'Acesso direto a pé ao Terminal 2 (sem ônibus). Aceita Sem Parar, Veloe, ConectCar, Taggy, cartão e QR Code.',
    routeSteps: [
      'Estacione preferencialmente no setor Leste (mais próximo das placas de Check-in B e C) e atravesse a faixa coberta em direção ao prédio do Terminal 2.',
      'Entre no saguão do Terminal 2 pelo Desembarque/Embarque Leste, usando como referência visual os balcões laranja da GOL (Check-ins B e C).',
      'Localize as escadas rolantes centrais entre os Check-ins C e B (próximo aos totens de autoatendimento e painéis de voos).',
      'Suba para o piso Mezanino / Praça de Alimentação Leste: o McDonald’s fica logo à vista na área pública, antes do raio-X.',
    ],
    visualLandmarks: [
      'Balcões laranja da GOL (Check-ins B e C)',
      'Escadas rolantes entre C e B',
      'Painéis eletrônicos de voos do T2 Leste',
      'Praça de Alimentação (Piso Mezanino — Área Pública)',
    ],
  },
  {
    id: 'parking-t3',
    shortLabel: 'Estac. T3',
    title: 'Estacionamento Terminal 3',
    subtitle: 'GRU Airport / Indigo • Edifício Garagem (100% Coberto)',
    category: 'parking',
    x: 9.8,
    y: 78.0,
    w: 11,
    h: 26,
    estimatedTime: '12 a 16 min a pé',
    availableModalities: ['edificio_garagem', 'premium', 'flex'],
    parkingNotes:
      'Edifício Garagem totalmente coberto (proteção contra sol e chuva), ligado por passarela coberta ao Terminal 3. Aceita tags automáticas, cartão e QR Code.',
    routeSteps: [
      'Saia do Edifício Garagem seguindo as placas "Terminal 3 — Embarque" pela passarela coberta até entrar no saguão principal do T3 (região dos balcões F, G e H).',
      'Com os balcões de check-in internacionais (LATAM Internacional, Air France, TAP, Emirates) à sua frente, vire à DIREITA seguindo as placas laranjas "Conexão Terminal 2".',
      'Atravesse todo o corredor panorâmico com esteiras rolantes que liga o Terminal 3 ao Terminal 2 (aprox. 6 min de caminhada plana).',
      'Ao chegar ao Terminal 2, você sairá próximo ao Check-in E (LATAM / Aerolíneas). Continue em frente à direita passando pelos setores D e C.',
      'Entre o Check-in C e o Check-in B (área da GOL), suba a escada rolante para o Mezanino / Praça de Alimentação Leste até o McDonald’s.',
    ],
    visualLandmarks: [
      'Passarela coberta do Edifício Garagem para o T3',
      'Placas laranjas "Terminal 2" ao lado do Check-in F',
      'Esteiras rolantes do corredor T3 → T2',
      'Balcões da LATAM (E/D) e depois GOL (C/B)',
    ],
  },
  {
    id: 'parking-t1',
    shortLabel: 'Estac. T1',
    title: 'Estacionamento Terminal 1',
    subtitle: 'GRU Airport / Indigo • Standard (Acesso via Ônibus Gratuito ao T2)',
    category: 'parking',
    x: 90.5,
    y: 48.0,
    w: 15,
    h: 38,
    estimatedTime: '15 a 22 min (ônibus gratuito + caminhada)',
    availableModalities: ['standard'],
    parkingNotes:
      'Pátio Standard ao lado do Terminal 1 (Azul). Não há passarela a pé entre o T1 e o T2: use o ônibus circular gratuito Interterminais (sai a cada ~10 min, 24h).',
    routeSteps: [
      'Caminhe até a fachada frontal do Terminal 1 (próximo ao Check-in A da Azul) e siga as placas "Transfer Gratuito / Ônibus Interterminais".',
      'Embarque no ônibus circular gratuito com destino ao Terminal 2 (trajeto rápido de cerca de 7 minutos).',
      'Desça no ponto do Terminal 2 — Leste (próximo aos portões de acesso dos Check-ins B e C da GOL).',
      'Entre no saguão, localize a escada rolante entre os Check-ins B e C e suba ao Mezanino / Praça de Alimentação Leste para chegar ao McDonald’s.',
    ],
    visualLandmarks: [
      'Fachada azul do Terminal 1 (Azul Linhas Aéreas)',
      'Ponto coberto do Ônibus Gratuito Interterminais',
      'Entrada Leste do Terminal 2 (Check-ins B e C)',
      'Escada rolante central para o Mezanino',
    ],
  },

  // ========================
  // TERMINAIS
  // ========================
  {
    id: 'terminal-2',
    shortLabel: 'Terminal 2',
    title: 'Terminal 2 (Principal)',
    subtitle: 'Voos Domésticos e América do Sul • Onde fica o McDonald’s',
    category: 'terminal',
    x: 51.0,
    y: 22.0,
    airlines: 'GOL, LATAM (Doméstico), Aerolíneas Argentinas, Copa, Avianca, Sky, JetSmart',
    estimatedTime: '2 a 5 min a pé',
    routeSteps: [
      'O McDonald’s está dentro do próprio Terminal 2, na Área Pública (antes da inspeção de segurança/embarque).',
      'Caminhe pelo saguão em direção à ala Leste (lado dos Check-ins C e B, onde ficam os balcões laranja da GOL).',
      'Entre os Check-ins C e B, pegue a escada rolante ou elevador até o piso Mezanino / Praça de Alimentação Leste.',
      'Logo ao subir, você verá os arcos dourados do McDonald’s em destaque.',
    ],
    visualLandmarks: [
      'Ala Leste do T2 (Check-ins B e C — GOL)',
      'McCafé próximo à região central',
      'Escadas rolantes do Mezanino de Alimentação',
    ],
  },
  {
    id: 'terminal-3',
    shortLabel: 'Terminal 3',
    title: 'Terminal 3 (Internacional)',
    subtitle: 'Voos Internacionais de Longa Distância',
    category: 'terminal',
    x: 13.8,
    y: 52.5,
    airlines: 'LATAM Internacional, Air France, American Airlines, TAP, Emirates, Lufthansa, United',
    estimatedTime: '9 a 12 min a pé',
    routeSteps: [
      'No saguão de embarque do Terminal 3 (piso dos Check-ins F, G e H), siga para a extremidade DIREITA passando pelo Check-in F.',
      'Entre no corredor de ligação sinalizado em laranja como "Terminal 2" e utilize as esteiras rolantes.',
      'Ao entrar no Terminal 2 (perto do Check-in E), siga reto passando pelos balcões D e C.',
      'Entre os Check-ins C e B (área da GOL), suba pela escada rolante até a Praça de Alimentação Leste (Mezanino) onde fica o McDonald’s.',
    ],
    visualLandmarks: [
      'Check-in F (entrada da passarela para o T2)',
      'Esteiras rolantes da passarela panorâmica',
      'Setores E → D → C → B no Terminal 2',
    ],
  },
  {
    id: 'terminal-1',
    shortLabel: 'Terminal 1',
    title: 'Terminal 1 (Azul)',
    subtitle: 'Operação exclusiva da Azul Linhas Aéreas',
    category: 'terminal',
    x: 81.2,
    y: 44.0,
    airlines: 'Azul Linhas Aéreas (voos domésticos)',
    estimatedTime: '12 a 18 min (transfer gratuito)',
    routeSteps: [
      'Saia pela porta principal do Terminal 1 (em frente ao Check-in A da Azul) e dirija-se ao ponto do Ônibus Gratuito Interterminais.',
      'Pegue o ônibus sentido Terminal 2 (passa a cada ~10 minutos, gratuito e 24h).',
      'Desembarque na ala Leste do Terminal 2 (Check-ins B e C).',
      'Entre no saguão e suba a escada rolante entre C e B para acessar o Mezanino / McDonald’s.',
    ],
    visualLandmarks: [
      'Balcões da Azul (Check-in A)',
      'Placa "Transfer Gratuito Terminais 2 e 3"',
      'Entrada Leste do Terminal 2 (Check-ins B/C)',
    ],
  },

  // ========================
  // BALCÕES DE CHECK-IN (A..H)
  // ========================
  {
    id: 'checkin-a',
    shortLabel: 'Check-in A',
    title: 'Balcão de Check-in A',
    subtitle: 'Terminal 1 • Azul Linhas Aéreas',
    category: 'checkin',
    x: 81.3,
    y: 33.2,
    airlines: 'Azul Linhas Aéreas',
    estimatedTime: '12 a 18 min (ônibus gratuito)',
    routeSteps: [
      'Do Check-in A (balcões azuis da Azul), saia pelas portas de vidro frontais do Terminal 1.',
      'Siga à direita pela calçada coberta até o ponto do Ônibus Gratuito Interterminais.',
      'Desça no Terminal 2 (parada Leste, próximo aos Check-ins B e C da GOL).',
      'Entre no saguão do T2 e suba as escadas rolantes entre os setores C e B até o piso Mezanino — o McDonald’s fica logo à frente.',
    ],
    visualLandmarks: [
      'Balcões da Azul no T1',
      'Ponto do ônibus circular gratuito',
      'Setores B e C (GOL) no T2',
    ],
  },
  {
    id: 'checkin-b',
    shortLabel: 'Check-in B',
    title: 'Balcão de Check-in B',
    subtitle: 'Terminal 2 (Ala Leste) • Muito próximo ao McDonald’s!',
    category: 'checkin',
    x: 62.8,
    y: 50.8,
    airlines: 'GOL Linhas Aéreas (Doméstico e Internacional)',
    estimatedTime: '1 a 2 min a pé',
    routeSteps: [
      'De costas para os balcões laranja da GOL no Check-in B, vire à ESQUERDA caminhando no sentido do Check-in C.',
      'Logo após passar pelos totens de autoatendimento e pelo corredor central entre B e C, localize a escada rolante de subida.',
      'Suba para o piso Mezanino / Praça de Alimentação Leste: o McDonald’s estará imediatamente visível à sua frente.',
    ],
    visualLandmarks: [
      'Balcões laranja da GOL (Check-in B)',
      'Placas de direção para Check-in C',
      'Escada rolante central entre B e C',
    ],
  },
  {
    id: 'checkin-c',
    shortLabel: 'Check-in C',
    title: 'Balcão de Check-in C',
    subtitle: 'Terminal 2 (Ala Leste/Central) • Praticamente embaixo do McDonald’s!',
    category: 'checkin',
    x: 52.6,
    y: 49.6,
    airlines: 'GOL Linhas Aéreas / Parceiras',
    estimatedTime: '1 min a pé',
    routeSteps: [
      'Você já está praticamente no ponto exato! Do Check-in C, olhe em direção ao Check-in B (à DIREITA de quem olha para os balcões).',
      'Pegue a escada rolante ou o elevador panorâmico logo entre os setores C e B para subir ao piso Mezanino.',
      'Ao chegar no Mezanino / Praça de Alimentação Leste, o McDonald’s está bem ali na área pública.',
    ],
    visualLandmarks: [
      'Placa amarela Check-in C',
      'Elevador e escada rolante entre C e B',
      'Arcos dourados do McDonald’s no Mezanino',
    ],
  },
  {
    id: 'checkin-d',
    shortLabel: 'Check-in D',
    title: 'Balcão de Check-in D',
    subtitle: 'Terminal 2 (Central) • LATAM Doméstico',
    category: 'checkin',
    x: 45.4,
    y: 43.8,
    airlines: 'LATAM Airlines (Voos Nacionais)',
    estimatedTime: '2 a 3 min a pé',
    routeSteps: [
      'De frente para os balcões da LATAM no Check-in D, vire à DIREITA seguindo pelo saguão principal rumo à ala Leste (Check-in C).',
      'Passe pela área central do Terminal 2 (onde ficam farmácias, cafés/McCafé e painéis de voos).',
      'Ao alcançar o espaço entre o Check-in C e o Check-in B (balcões da GOL), suba a escada rolante para o Mezanino / Praça de Alimentação até o McDonald’s.',
    ],
    visualLandmarks: [
      'Balcões da LATAM (Check-in D)',
      'Corredor central com McCafé e lojas',
      'Escada rolante entre Check-in C e B',
    ],
  },
  {
    id: 'checkin-e',
    shortLabel: 'Check-in E',
    title: 'Balcão de Check-in E',
    subtitle: 'Terminal 2 (Ala Oeste) • LATAM / Companhias Sul-Americanas',
    category: 'checkin',
    x: 35.8,
    y: 39.2,
    airlines: 'LATAM, Aerolíneas Argentinas, Copa Airlines, Avianca, Sky, JetSmart',
    estimatedTime: '4 a 5 min a pé',
    routeSteps: [
      'Saindo do Check-in E, caminhe para a DIREITA pelo saguão do Terminal 2 seguindo as placas de "Check-in D / C / B".',
      'Passe em frente aos balcões da LATAM no Check-in D e continue reto atravessando a área central de lojas.',
      'Chegando entre os Check-ins C e B (balcões laranja da GOL), suba a escada rolante para o Mezanino / Praça de Alimentação Leste — o McDonald’s fica logo no alto.',
    ],
    visualLandmarks: [
      'Check-in E (próximo à chegada da passarela do T3)',
      'Check-in D (LATAM) no caminho',
      'Escada rolante entre Check-in C e B (GOL)',
    ],
  },
  {
    id: 'checkin-f',
    shortLabel: 'Check-in F',
    title: 'Balcão de Check-in F',
    subtitle: 'Terminal 3 • Entrada da passarela para o Terminal 2',
    category: 'checkin',
    x: 17.6,
    y: 41.2,
    airlines: 'LATAM Internacional / Companhias Europeias',
    estimatedTime: '8 a 10 min a pé',
    routeSteps: [
      'O Check-in F é o mais próximo da conexão! Siga imediatamente à DIREITA entrando no corredor com placa laranja "Terminal 2".',
      'Percorra a passarela coberta usando as esteiras rolantes até entrar no Terminal 2 (você sairá junto ao Check-in E).',
      'No Terminal 2, siga reto passando pelos Check-ins E, D e C até o espaço entre C e B (área da GOL).',
      'Suba pela escada rolante ao piso Mezanino / Praça de Alimentação Leste para encontrar o McDonald’s.',
    ],
    visualLandmarks: [
      'Placa laranja "Terminal 2" logo ao lado do Check-in F',
      'Esteiras rolantes do corredor de conexão',
      'Check-ins E → D → C → B no Terminal 2',
    ],
  },
  {
    id: 'checkin-g',
    shortLabel: 'Check-in G',
    title: 'Balcão de Check-in G',
    subtitle: 'Terminal 3 (Centro) • Companhias Internacionais',
    category: 'checkin',
    x: 13.8,
    y: 41.2,
    airlines: 'American Airlines, Air France, KLM, Delta, Iberia',
    estimatedTime: '9 a 11 min a pé',
    routeSteps: [
      'Do Check-in G (centro do Terminal 3), vire à DIREITA passando em frente ao Check-in F.',
      'Entre na passarela de conexão sinalizada como "Terminal 2" e aproveite as esteiras rolantes.',
      'Ao entrar no Terminal 2 pelo Check-in E, continue reto passando pelos balcões D e C.',
      'Entre os Check-ins C e B (balcões da GOL), suba a escada rolante para o Mezanino / Praça de Alimentação Leste onde está o McDonald’s.',
    ],
    visualLandmarks: [
      'Check-in F à direita',
      'Passarela com esteiras rolantes T3 → T2',
      'Balcões da LATAM (D) e GOL (C/B)',
    ],
  },
  {
    id: 'checkin-h',
    shortLabel: 'Check-in H',
    title: 'Balcão de Check-in H',
    subtitle: 'Terminal 3 (Extremo Oeste) • Companhias Internacionais',
    category: 'checkin',
    x: 10.1,
    y: 41.2,
    airlines: 'TAP Air Portugal, Emirates, Lufthansa, Qatar, Swiss, British Airways',
    estimatedTime: '10 a 13 min a pé',
    routeSteps: [
      'Do Check-in H, caminhe para a DIREITA atravessando o saguão do Terminal 3 passando pelos Check-ins G e F.',
      'Após o Check-in F, acesse o corredor de conexão com placas laranjas "Terminal 2" e siga pelas esteiras rolantes.',
      'Você entrará no Terminal 2 pelo setor E; siga em frente passando pelos setores D (LATAM) e C (GOL).',
      'Entre o Check-in C e o Check-in B, suba a escada rolante para o piso Mezanino / Praça de Alimentação Leste e você estará no McDonald’s.',
    ],
    visualLandmarks: [
      'Setores G e F no Terminal 3',
      'Corredor de conexão T3 → T2 com esteiras rolantes',
      'Escada rolante central entre C e B no Terminal 2',
    ],
  },

  // ========================
  // DESTINO: MCDONALD'S
  // ========================
  {
    id: 'mcdonalds',
    shortLabel: 'McDonald’s',
    title: 'McDonald’s — Terminal 2 (GRU)',
    subtitle: 'Área Pública • Piso Mezanino / Praça de Alimentação Leste • 24h',
    category: 'destination',
    x: MCDONALDS_COORDS.x,
    y: MCDONALDS_COORDS.y,
    estimatedTime: 'Ponto de Destino',
    routeSteps: [
      'Localizado na Área Pública do Terminal 2 (não é necessário cartão de embarque nem passar pelo raio-X).',
      'Fica no piso Mezanino / Praça de Alimentação Leste, bem acima da região entre os Check-ins C e B (área da GOL).',
      'Funcionamento 24 horas — ideal como ponto de encontro oficial da Tradição em Guarulhos.',
    ],
    visualLandmarks: [
      'Piso Mezanino do Terminal 2 (Área Pública)',
      'Logo acima dos Check-ins C e B (GOL)',
      'Acesso direto por escada rolante e elevador',
    ],
  },
];

const EXTERNAL_PARKING_LINKS: { name: string; url: string }[] = [
  {
    name: 'Urban Park GRU',
    url: 'https://www.urbanparkgru.com.br/?utm_source=google&utm_medium=cpc&utm_campaign=1779879329&utm_id=1779879329&utm_term=%2Bestacionamento%20%2Baeroporto%20%2Bguarulhos%20%2Bbarato&utm_content=74632845052&matchtype=b&network=g&device=c&gad_source=1&gad_campaignid=1779879329&gclid=Cj0KCQiArsjZBhCbARIsAIeuNokpXbHJIe_VlxnSIPYFNGj182ii2I6EmpT3unRtKqw-3BV0XTSmITwaAmq6EALw_wcB',
  },
  {
    name: 'Bandeira Park',
    url: 'https://www.bandeirapark.com.br/estacionamento-aeroporto-guarulhos?gad_source=1&gad_campaignid=23490155891&gclid=Cj0KCQiArsjZBhCbARIsAIeuNok9QW4I9_HS1_Y0YRLZPuCwrq92wG2Q79fQu78SWF8cv49H-QrqOEQaAjJhEALw_wcB',
  },
  {
    name: 'EconoPark',
    url: 'https://www.econoparkaeroporto.com.br/Reservas.aspx',
  },
];

const GRU_OFFICIAL_PARKING_SOURCE_URL =
  'https://www.gru.com.br/pt/passageiro/como-chegar-sair/estacionamento';

/**
 * Official GRU Airport / Indigo tariff table (1h to 5h):
 * - Standard (T1, T2): 1h R$ 32 | 2h R$ 56 | 3h R$ 65 | 4h R$ 73 | 5h+ (até 1 diária) R$ 83
 * - Premium / Edifício Garagem (T2, T3) & Flex (T3):
 *   1h R$ 40 | 2h R$ 70 | 3h R$ 82 | 4h R$ 93 | 5h+ (até 1 diária) R$ 112
 */
function calculateGruParkingPrice(
  modality: ParkingModality,
  hours: number,
): {
  counterPrice: number;
  onlineEstimate: number;
  bracketLabel: string;
  formulaExplanation: string;
  modalityLabel: string;
} {
  const clampedHours = Math.max(1, Math.min(5, Math.round(hours)));
  const isStandard = modality === 'standard';
  const modalityLabel = PARKING_MODALITY_LABELS[modality];

  const table = isStandard
    ? { h1: 32, h2: 56, h3: 65, h4: 73, d1: 83, onlineDay: 50.5 }
    : { h1: 40, h2: 70, h3: 82, h4: 93, d1: 112, onlineDay: 62.05 };

  if (clampedHours === 1) {
    return {
      counterPrice: table.h1,
      onlineEstimate: table.h1,
      bracketLabel: `Até 1h • ${modalityLabel}`,
      formulaExplanation: `Tabela oficial GRU (${modalityLabel}): Até 1h = ${formatBRL(table.h1)}.`,
      modalityLabel,
    };
  }
  if (clampedHours === 2) {
    const diff = table.h2 - table.h1;
    return {
      counterPrice: table.h2,
      onlineEstimate: table.h2,
      bracketLabel: `Até 2h • ${modalityLabel}`,
      formulaExplanation: `Tabela oficial GRU (${modalityLabel}): ${formatBRL(table.h1)} (1ª hora) + ${formatBRL(diff)} (2ª hora) = ${formatBRL(table.h2)}.`,
      modalityLabel,
    };
  }
  if (clampedHours === 3) {
    const diff = table.h3 - table.h2;
    return {
      counterPrice: table.h3,
      onlineEstimate: table.h3,
      bracketLabel: `Até 3h • ${modalityLabel}`,
      formulaExplanation: `Tabela oficial GRU (${modalityLabel}): ${formatBRL(table.h2)} (até 2h) + ${formatBRL(diff)} (3ª hora) = ${formatBRL(table.h3)}.`,
      modalityLabel,
    };
  }
  if (clampedHours === 4) {
    const diff = table.h4 - table.h3;
    return {
      counterPrice: table.h4,
      onlineEstimate: table.h4,
      bracketLabel: `Até 4h • ${modalityLabel}`,
      formulaExplanation: `Tabela oficial GRU (${modalityLabel}): ${formatBRL(table.h3)} (até 3h) + ${formatBRL(diff)} (4ª hora) = ${formatBRL(table.h4)}.`,
      modalityLabel,
    };
  }
  return {
    counterPrice: table.d1,
    onlineEstimate: table.onlineDay,
    bracketLabel: `5h (até 1 diária) • ${modalityLabel}`,
    formulaExplanation: `Tabela oficial GRU (${modalityLabel}): acima de 4h aplica-se a faixa "Até 1 diária" = ${formatBRL(table.d1)}.`,
    modalityLabel,
  };
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function MapScreen({ onClose }: MapScreenProps) {
  const [selectedId, setSelectedId] = useState<string>('parking-t2');
  const [selectorTab, setSelectorTab] = useState<'parking' | 'terminal' | 'checkin'>('parking');
  const [selectedModalityByParking, setSelectedModalityByParking] = useState<
    Record<string, ParkingModality>
  >({
    'parking-t1': 'standard',
    'parking-t2': 'standard',
    'parking-t3': 'edificio_garagem',
  });

  function handleSelectLocation(loc: MapLocationPoint) {
    setSelectedId(loc.id);
    if (loc.category === 'parking' || loc.category === 'terminal' || loc.category === 'checkin') {
      setSelectorTab(loc.category);
    }
  }

  // Parking stay simulator state (hours only: 1h..24h)
  const [simHours, setSimHours] = useState<number>(2);

  // Interactive zoom & pan state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isCtrlZActive, setIsCtrlZActive] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zKeyDownRef = useRef<boolean>(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const selectedLocation = useMemo(
    () => MAP_LOCATIONS.find((loc) => loc.id === selectedId) ?? MAP_LOCATIONS[0],
    [selectedId],
  );

  const availableModalities = selectedLocation.availableModalities ?? ['standard'];
  const activeModality: ParkingModality =
    selectedModalityByParking[selectedLocation.id] &&
    availableModalities.includes(selectedModalityByParking[selectedLocation.id])
      ? selectedModalityByParking[selectedLocation.id]
      : availableModalities[0];

  const parkingSimulation = useMemo(() => {
    if (selectedLocation.category !== 'parking') return null;
    return calculateGruParkingPrice(activeModality, simHours);
  }, [selectedLocation.category, activeModality, simHours]);

  function clampZoom(next: number): number {
    return Math.max(1, Math.min(3.2, Math.round(next * 100) / 100));
  }

  function clampPan(nx: number, ny: number, currentZoom: number): { x: number; y: number } {
    if (currentZoom <= 1) return { x: 0, y: 0 };
    const el = viewportRef.current;
    const w = el?.clientWidth ?? 360;
    const h = el?.clientHeight ?? 190;
    const maxX = ((currentZoom - 1) * w) / 2;
    const maxY = ((currentZoom - 1) * h) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }

  function applyZoom(nextZoom: number) {
    const clamped = clampZoom(nextZoom);
    setZoom(clamped);
    setPan((prev) => clampPan(prev.x, prev.y, clamped));
  }

  // Track Ctrl + Z key state for desktop zoom (Ctrl + Z + mouse wheel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'z') {
        zKeyDownRef.current = true;
        if (e.ctrlKey) {
          e.preventDefault();
          setIsCtrlZActive(true);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'z' || !e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') zKeyDownRef.current = false;
        setIsCtrlZActive(false);
      }
    };
    const onBlur = () => {
      zKeyDownRef.current = false;
      setIsCtrlZActive(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Non-passive wheel listener on map viewport so Ctrl + Z + scroll zooms smoothly without scrolling page
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey && zKeyDownRef.current) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.25 : -0.25;
        setZoom((prev) => {
          const next = clampZoom(prev + delta);
          setPan((p) => clampPan(p.x, p.y, next));
          return next;
        });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Touch pinch-to-zoom handlers
  function getTouchDistance(e: ReactTouchEvent<HTMLDivElement>): number {
    const t0 = e.touches[0];
    const t1 = e.touches[1];
    return Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
  }

  function handleTouchStart(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e);
      pinchStartZoomRef.current = zoom;
    }
  }

  function handleTouchMove(e: ReactTouchEvent<HTMLDivElement>) {
    if (e.touches.length === 2 && pinchStartDistRef.current !== null) {
      const dist = getTouchDistance(e);
      const scaleFactor = dist / pinchStartDistRef.current;
      applyZoom(pinchStartZoomRef.current * scaleFactor);
    }
  }

  function handleTouchEnd() {
    pinchStartDistRef.current = null;
  }

  // Pan handlers when zoomed in
  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan(clampPan(dragRef.current.origPanX + dx, dragRef.current.origPanY + dy, zoom));
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  const parkingLocations = MAP_LOCATIONS.filter((l) => l.category === 'parking');
  const terminalLocations = MAP_LOCATIONS.filter((l) => l.category === 'terminal');
  const checkinLocations = MAP_LOCATIONS.filter((l) => l.category === 'checkin');

  return (
    <main className="gru-map-screen" aria-label="Mapa Interativo — Aeroporto de Guarulhos (GRU)">
      <header className="gru-map-header">
        <button
          type="button"
          className="gru-map-back-btn"
          onClick={onClose}
          aria-label="Voltar para a tela inicial"
        >
          ← Voltar
        </button>
        <div className="gru-map-header-titles">
          <h1 className="gru-map-title">MAPA GRU</h1>
          <span className="gru-map-subtitle">Rota para o McDonald’s • T2</span>
        </div>
      </header>

      <div className="gru-map-scroll">
        {/* Interactive Zoomable Map Card */}
        <section className="gru-map-stage-card" aria-label="Mapa clicável do Aeroporto de Guarulhos">
          <div className="gru-map-toolbar">
            <span className="gru-map-zoom-hint">
              {isCtrlZActive
                ? 'Modo Zoom ativo — gire o scroll!'
                : 'Pinça ou Ctrl+Z+Scroll para zoom'}
            </span>
            <div className="gru-map-zoom-controls">
              <button
                type="button"
                className="gru-map-zoom-btn"
                onClick={() => applyZoom(zoom - 0.35)}
                disabled={zoom <= 1}
                aria-label="Diminuir zoom"
              >
                −
              </button>
              <button
                type="button"
                className="gru-map-zoom-btn gru-map-zoom-btn--reset"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Resetar zoom"
              >
                {zoom.toFixed(1)}×
              </button>
              <button
                type="button"
                className="gru-map-zoom-btn"
                onClick={() => applyZoom(zoom + 0.35)}
                disabled={zoom >= 3.2}
                aria-label="Aumentar zoom"
              >
                +
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            className={`gru-map-viewport ${zoom > 1 ? 'gru-map-viewport--zoomed' : ''}`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <div
              className="gru-map-canvas"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
            >
              <img
                src="/mapa/gru-mapa.jpg"
                alt="Planta do Aeroporto Internacional de Guarulhos (Terminais 1, 2 e 3)"
                className="gru-map-img"
                draggable={false}
              />

              {/* Animated dashed path from selected point to McDonald's */}
              {selectedLocation.id !== 'mcdonalds' && (
                <svg
                  className="gru-map-route-svg"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <line
                    x1={selectedLocation.x}
                    y1={selectedLocation.y}
                    x2={MCDONALDS_COORDS.x}
                    y2={MCDONALDS_COORDS.y}
                    stroke="#E11D48"
                    strokeWidth="0.95"
                    strokeDasharray="2.2 1.6"
                    strokeLinecap="round"
                  />
                  <circle cx={selectedLocation.x} cy={selectedLocation.y} r="1.4" fill="#1D4ED8" />
                </svg>
              )}

              {/* Clickable Parking Zones */}
              {parkingLocations.map((loc) => {
                const isSelected = selectedId === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className={`gru-map-zone gru-map-zone--parking ${
                      isSelected ? 'gru-map-zone--active' : ''
                    }`}
                    style={{
                      left: `${loc.x}%`,
                      top: `${loc.y}%`,
                      width: `${loc.w}%`,
                      height: `${loc.h}%`,
                    }}
                    onClick={() => handleSelectLocation(loc)}
                    aria-label={`Selecionar ${loc.title}`}
                    title={loc.title}
                  >
                    <span className="gru-map-zone-tag">R$</span>
                  </button>
                );
              })}

              {/* Clickable Terminal Pins */}
              {terminalLocations.map((loc) => {
                const isSelected = selectedId === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className={`gru-map-hotspot gru-map-hotspot--terminal ${
                      isSelected ? 'gru-map-hotspot--active' : ''
                    }`}
                    style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
                    onClick={() => handleSelectLocation(loc)}
                    aria-label={`Selecionar ${loc.title}`}
                    title={loc.title}
                  />
                );
              })}

              {/* Clickable Check-in Yellow Boxes (A..H) */}
              {checkinLocations.map((loc) => {
                const isSelected = selectedId === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className={`gru-map-hotspot gru-map-hotspot--checkin ${
                      isSelected ? 'gru-map-hotspot--active' : ''
                    }`}
                    style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
                    onClick={() => handleSelectLocation(loc)}
                    aria-label={`Selecionar ${loc.title}`}
                    title={loc.title}
                  />
                );
              })}

              {/* McDonald's Destination Pin */}
              <button
                type="button"
                className={`gru-map-mcd-pin ${
                  selectedId === 'mcdonalds' ? 'gru-map-mcd-pin--active' : ''
                }`}
                style={{ left: `${MCDONALDS_COORDS.x}%`, top: `${MCDONALDS_COORDS.y}%` }}
                onClick={() => setSelectedId('mcdonalds')}
                aria-label="Destino: McDonald's Terminal 2"
                title="McDonald's — Terminal 2"
              >
                <img
                  src="/mapa/mcdonalds-pin.png"
                  alt="McDonald's"
                  className="gru-map-mcd-pin-img"
                  draggable={false}
                />
              </button>
            </div>
          </div>

          <p className="gru-map-tap-tip">Toque no mapa ou escolha onde você está:</p>

          {/* Clean Tabbed Quick Selector */}
          <div className="gru-map-selector-tabs" role="tablist" aria-label="Categoria de origem">
            <button
              type="button"
              role="tab"
              aria-selected={selectorTab === 'parking'}
              className={`gru-map-selector-tab ${
                selectorTab === 'parking' ? 'gru-map-selector-tab--active' : ''
              }`}
              onClick={() => setSelectorTab('parking')}
            >
              Estacionamento
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectorTab === 'terminal'}
              className={`gru-map-selector-tab ${
                selectorTab === 'terminal' ? 'gru-map-selector-tab--active' : ''
              }`}
              onClick={() => setSelectorTab('terminal')}
            >
              Terminal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectorTab === 'checkin'}
              className={`gru-map-selector-tab ${
                selectorTab === 'checkin' ? 'gru-map-selector-tab--active' : ''
              }`}
              onClick={() => setSelectorTab('checkin')}
            >
              Check-in (A–H)
            </button>
          </div>

          {selectorTab === 'parking' && (
            <div className="gru-map-chips-grid">
              {parkingLocations.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={`gru-map-chip gru-map-chip--parking ${
                    selectedId === loc.id ? 'gru-map-chip--active' : ''
                  }`}
                  onClick={() => handleSelectLocation(loc)}
                >
                  🅿 {loc.shortLabel}
                </button>
              ))}
            </div>
          )}

          {selectorTab === 'terminal' && (
            <div className="gru-map-chips-grid">
              {terminalLocations.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className={`gru-map-chip ${selectedId === loc.id ? 'gru-map-chip--active' : ''}`}
                  onClick={() => handleSelectLocation(loc)}
                >
                  {loc.shortLabel}
                </button>
              ))}
            </div>
          )}

          {selectorTab === 'checkin' && (
            <div className="gru-map-checkin-grid" aria-label="Selecionar balcão de check-in">
              {checkinLocations.map((loc) => {
                const letter = loc.shortLabel.replace('Check-in ', '');
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className={`gru-map-letter-btn ${
                      selectedId === loc.id ? 'gru-map-letter-btn--active' : ''
                    }`}
                    onClick={() => handleSelectLocation(loc)}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Selected Location Info + Route Instructions */}
        <section className="gru-map-info-card" aria-label="Detalhes do local e rota">
          <div className="gru-map-info-head">
            <div>
              <span className="gru-map-info-badge">
                {selectedLocation.category === 'parking'
                  ? 'ESTACIONAMENTO OFICIAL GRU'
                  : selectedLocation.category === 'checkin'
                    ? 'BALCÃO DE CHECK-IN'
                    : selectedLocation.category === 'terminal'
                      ? 'TERMINAL'
                      : 'DESTINO'}
              </span>
              <h2 className="gru-map-info-title">{selectedLocation.title}</h2>
              <p className="gru-map-info-sub">{selectedLocation.subtitle}</p>
            </div>
            <span className="gru-map-time-pill">{selectedLocation.estimatedTime}</span>
          </div>

          {selectedLocation.airlines && (
            <div className="gru-map-airlines-box">
              <span className="gru-map-airlines-label">Companhias aéreas de referência:</span>
              <span className="gru-map-airlines-text">{selectedLocation.airlines}</span>
            </div>
          )}

          {/* Parking Price Simulator — Hours only (1h..5h) + Clear Modality Selector */}
          {selectedLocation.category === 'parking' && parkingSimulation && (
            <div className="gru-parking-sim" aria-label="Simulador de preço por horas">
              <div className="gru-parking-sim-head">
                <h3 className="gru-parking-sim-title">Simular tempo de permanência</h3>
              </div>

              {/* Modality selector (Standard / Premium / Edifício Garagem / Flex) */}
              <div className="gru-parking-modality-block">
                <span className="gru-parking-modality-label">
                  Modalidade escolhida:{' '}
                  <strong>{PARKING_MODALITY_LABELS[activeModality]}</strong>
                </span>
                <div className="gru-parking-modality-row" role="radiogroup" aria-label="Modalidade do estacionamento">
                  {availableModalities.map((mod) => (
                    <button
                      key={mod}
                      type="button"
                      role="radio"
                      aria-checked={activeModality === mod}
                      className={`gru-parking-modality-btn ${
                        activeModality === mod ? 'gru-parking-modality-btn--active' : ''
                      }`}
                      onClick={() =>
                        setSelectedModalityByParking((prev) => ({
                          ...prev,
                          [selectedLocation.id]: mod,
                        }))
                      }
                    >
                      {PARKING_MODALITY_LABELS[mod]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="gru-parking-presets gru-parking-presets--5">
                {[1, 2, 3, 4, 5].map((h) => (
                  <button
                    key={h}
                    type="button"
                    className={`gru-parking-preset ${
                      simHours === h ? 'gru-parking-preset--active' : ''
                    }`}
                    onClick={() => setSimHours(h)}
                  >
                    {h}h
                  </button>
                ))}
              </div>

              <div className="gru-parking-result-box">
                <div className="gru-parking-result-main">
                  <span className="gru-parking-result-label">{parkingSimulation.bracketLabel}</span>
                  <span className="gru-parking-result-price">
                    {formatBRL(parkingSimulation.counterPrice)}
                  </span>
                </div>
                <p className="gru-parking-formula">{parkingSimulation.formulaExplanation}</p>
              </div>

              {selectedLocation.parkingNotes && (
                <p className="gru-parking-notes">{selectedLocation.parkingNotes}</p>
              )}

              <div className="gru-parking-source-wrap">
                <a
                  href={GRU_OFFICIAL_PARKING_SOURCE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gru-parking-source-btn"
                >
                  <span>Consultar fonte oficial (GRU Airport)</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            </div>
          )}

          {/* Step-by-Step Walking / Transfer Instructions */}
          <div className="gru-route-block">
            <h3 className="gru-route-heading">
              {selectedLocation.id === 'mcdonalds'
                ? 'Sobre o ponto de encontro'
                : 'Como chegar ao McDonald’s (Terminal 2)'}
            </h3>
            <ol className="gru-route-steps">
              {selectedLocation.routeSteps.map((stepText, idx) => (
                <li key={idx} className="gru-route-step">
                  <span className="gru-route-step-num">{idx + 1}</span>
                  <span className="gru-route-step-text">{stepText}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="gru-landmarks-block">
            <span className="gru-landmarks-label">Pontos visuais de referência:</span>
            <div className="gru-landmarks-list">
              {selectedLocation.visualLandmarks.map((mark, idx) => (
                <span key={idx} className="gru-landmark-chip">
                  • {mark}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Practical Suggestions Card */}
        <section className="gru-suggestions-card" aria-label="Sugestões para sua chegada">
          <h3 className="gru-suggestions-title">Sugestões úteis em Guarulhos (GRU)</h3>
          <ul className="gru-suggestions-list">
            <li>
              <strong>Mais rápido até o McDonald’s:</strong> estacione no{' '}
              <strong>Estacionamento T2 (Setor Leste)</strong> — acesso direto a pé em 3 a 5 min
              até os Check-ins B e C.
            </li>
            <li>
              <strong>Estacionamentos próximos com translado 24h:</strong> para economizar em
              permanências mais longas, os pátios no entorno oferecem van gratuita até os terminais
              (diárias a partir de R$ 18–35):
              <div className="gru-external-links">
                {EXTERNAL_PARKING_LINKS.map((item) => (
                  <a
                    key={item.name}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gru-external-link-chip"
                  >
                    <span>{item.name}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>
            </li>
            <li>
              <strong>Chegando pelo Terminal 1:</strong> não tente ir a pé pela via expressa — use o{' '}
              <strong>Ônibus Gratuito Interterminais</strong> (passa a cada ~10 min, 24h).
            </li>
            <li>
              <strong>Aberto 24 horas:</strong> o McDonald’s do T2 fica na{' '}
              <strong>Área Pública</strong> (antes do raio-X), então qualquer pessoa pode acessar
              sem passagem aérea.
            </li>
          </ul>
        </section>

        {/* Bottom Google Maps Route Button */}
        <a
          href={GOOGLE_MAPS_MCDONALDS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="gru-gmaps-btn"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2.5C7.86 2.5 4.5 5.86 4.5 10C4.5 15.25 12 21.5 12 21.5C12 21.5 19.5 15.25 19.5 10C19.5 5.86 16.14 2.5 12 2.5Z"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="10" r="2.8" fill="#FFFFFF" />
          </svg>
          <span>Abrir rota no Google Maps (McDonald’s)</span>
        </a>
      </div>
    </main>
  );
}
