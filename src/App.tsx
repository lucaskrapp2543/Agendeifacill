import React, { lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';
import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom';
import { CacheBuster } from './components/CacheBuster';
import { AgendeiFacil30UpdateModal } from './components/AgendeiFacil30UpdateModal';
import { AppStandbyGuard } from './components/AppStandbyGuard';
import { ConnectionStatus } from './components/ConnectionStatus';
import { EnvironmentError } from './components/EnvironmentError';
import { RefreshButton } from './components/RefreshButton';
import { UpdateNotification } from './components/UpdateNotification';
import { registerServiceWorker } from './utils/serviceWorker';
import { shouldDisableAggressiveReloads } from './utils/browserEnv';

import { PWARedirect } from './components/PWARedirect';

const RootRoute = () => {
  const isNative = (window as any).Capacitor?.isNativePlatform?.() ?? false;
  if (isNative) return <Navigate to="/login" replace />;
  return <LandingVendas />;
};

// Teste de configuração - novo computador

// Pages
import BookingPage from './pages/BookingPage';
import BookingSimplePage from './pages/BookingSimplePage';
import BookingChatPage from './pages/BookingChatPage';
import CadastroEstabelecimento060622 from './pages/CadastroEstabelecimento060622';
import CadastroPremium060622 from './pages/CadastroPremium060622';
import ClientDashboard from './pages/ClientDashboard';
// ETAPA 2: o painel do barbeiro é a MAIOR tela do sistema (~45 mil linhas: agenda,
// comanda, financeiro, assinantes, profissionais, produtos, metas, WhatsApp...).
// Só quem faz login como estabelecimento usa. Carregar sob demanda tira esse peso
// de todo cliente que abre o link de agendamento — que é a maioria dos acessos.
// A lógica das telas continua idêntica; muda só quando o arquivo é baixado.
const EstablishmentDashboard = lazy(() => import('./pages/EstablishmentDashboard'));
import EstablishmentDirectBooking from './pages/EstablishmentDirectBooking';
import LandingInfo from './pages/LandingInfo';
import LandingPage from './pages/LandingPage';
import LandingVendas from './pages/LandingVendas';
import DataDeletionPage from './pages/DataDeletionPage';
import Login from './pages/Login';
import NotFound from './pages/NotFound';
import Planos from './pages/Planos';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import PremiumDashboard from './pages/PremiumDashboard';
import Register from './pages/Register';
import RegistrationFreeSuccess from './pages/RegistrationFreeSuccess';
import RegistrationSuccess from './pages/RegistrationSuccess';
import { Success } from './pages/Success';
import Suporte060622 from './pages/Suporte060622';
import TermsOfServicePage from './pages/TermsOfServicePage';
import ViewAppointmentsPage from './pages/ViewAppointmentsPage';

// ── ETAPA 1 do enxugamento do carregamento ──────────────────────────────────
// O site inteiro vinha num único arquivo de ~4,1 MB: quem abria o link de
// agendamento de uma barbearia baixava JUNTO o painel admin, o painel do
// barbeiro e todas as landings — sendo que ia usar só a tela de agendar.
// Isso inflou o bandwidth do Netlify (57,4 GB só em agendeifacil.com num mês).
//
// `lazy` faz o painel admin ser baixado SÓ quando alguém abre /dashboard/admin.
// O código da tela não muda em nada — a lógica de horários, bloqueios, agenda e
// financeiro continua idêntica; muda apenas O MOMENTO em que o arquivo é baixado.
// Começando pelo admin de propósito: é a tela de menor risco (só o dono usa).
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
import AppInstallPage from './pages/AppInstallPage';
import BlockedPage from './pages/BlockedPage';
import CadastroAg from './pages/CadastroAg';
import Cadastrar from './pages/Cadastrar';
import MontarPlano from './pages/MontarPlano';
import Conhecer from './pages/Conhecer';
import ConhecerV2 from './pages/ConhecerV2';
import ConhecerV3 from './pages/ConhecerV3';
import ConhecerV4 from './pages/ConhecerV4';
import ConhecerV5 from './pages/ConhecerV5';
import RecoveryPassword from './pages/RecoveryPassword';
import ResetPassword from './pages/ResetPassword';
import TesteFree from './pages/TesteFree';
import VerTestesFree from './pages/VerTestesFree';
import VerUsuariosGratis060622 from './pages/VerUsuariosGratis060622';

// Protected Routes
import BlockedCheck from './components/BlockedCheck';
import ProtectedRoute from './components/ProtectedRoute';

function App() {
  // Verificar se as variáveis de ambiente estão configuradas
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  // Verificar e limpar dados corrompidos na inicialização
  React.useEffect(() => {
    // Importar e executar limpeza preventiva
    if (!shouldDisableAggressiveReloads()) {
      import('./utils/cacheCleaner').then(({ checkAndCleanCorruptedData }) => {
        checkAndCleanCorruptedData();
      });
    }
  }, []);

  // Registrar Service Worker
  React.useEffect(() => {
    registerServiceWorker();
  }, []);

  // Se as variáveis não estão configuradas, mostrar tela de erro
  if (!supabaseUrl || !supabaseAnonKey) {
    return <EnvironmentError />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
        <CacheBuster />
        <ConnectionStatus />
        <AgendeiFacil30UpdateModal />
        <UpdateNotification />
        <RefreshButton />
        <Toaster
          position="top-center"
          // Acima de modais do dashboard (ex.: ReservarCliente z-[10020], intros z-[10030])
          containerStyle={{ zIndex: 10050 }}
          toastOptions={{
            style: {
              background: '#1a1b1c',
              color: '#ffffff',
              border: '1px solid #374151',
              marginTop: '80px', // Adiciona margem para não ficar em cima do header
              zIndex: 10050,
            }
          }}
        />
            <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <PWARedirect />
              <AppStandbyGuard />
              <Routes>
                  <Route path="/" element={<RootRoute />} />
                  <Route path="/info" element={<LandingInfo />} />
                  <Route path="/landing" element={<LandingPage />} />
                  <Route path="/planos" element={<Planos />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/recovery-password" element={<RecoveryPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/view-appointments" element={<ViewAppointmentsPage />} />
                  <Route path="/conhecer" element={<Conhecer />} />
                  <Route path="/conhecerv2" element={<ConhecerV2 />} />
                  <Route path="/conhecerv3" element={<ConhecerV3 />} />
                  <Route path="/conhecerv4" element={<ConhecerV4 />} />
                  <Route path="/conhecerv5" element={<ConhecerV5 />} />
                  <Route path="/cadastroag" element={<CadastroAg />} />
                  {/* Conta nova depois de pagar na Cakto (precisa ficar antes de "/:slug") */}
                  <Route path="/cadastrar" element={<Cadastrar />} />
                  {/* Plano novo: a pessoa marca os adicionais e segue para o pagamento daquela combinação */}
                  <Route path="/assinar" element={<MontarPlano />} />
                  <Route path="/testefree" element={<TesteFree />} />
                  <Route path="/suporte060622" element={<Suporte060622 />} />

                  <Route path="/verusuariosgratis060622" element={<VerUsuariosGratis060622 />} />
                  <Route
                    path="/ver-testes-free"
                    element={
                      <ProtectedRoute allowedRoles={['support']}>
                        <VerTestesFree />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/cadastropremium060622" element={<CadastroPremium060622 />} />
                  <Route path="/cadastroestabelecimento060622" element={<CadastroEstabelecimento060622 />} />
                  <Route path="/app" element={<AppInstallPage />} />

                  {/* Protected Routes */}
                  <Route
                    path="/dashboard/client"
                    element={
                      <ProtectedRoute allowedRoles={['client']}>
                        <ClientDashboard />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/dashboard/premium"
                    element={
                      <ProtectedRoute allowedRoles={['premium']}>
                        <PremiumDashboard />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/dashboard/establishment"
                    element={
                      <ProtectedRoute allowedRoles={['establishment']}>
                        <BlockedCheck>
                          <Suspense
                            fallback={
                              <div className="min-h-screen flex items-center justify-center bg-[#1a1b1c]">
                                <div className="text-center">
                                  <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mx-auto mb-3" />
                                  <p className="text-sm text-gray-300">Carregando seu painel...</p>
                                </div>
                              </div>
                            }
                          >
                            <EstablishmentDashboard />
                          </Suspense>
                        </BlockedCheck>
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="/dashboard/admin"
                    element={
                      // Suspense cobre o instante do download da tela (só na 1ª vez;
                      // depois fica em cache do navegador). Sem ele a tela pisca em branco.
                      <Suspense
                        fallback={
                          <div className="min-h-screen flex items-center justify-center bg-gray-50">
                            <div className="text-center">
                              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mx-auto mb-3" />
                              <p className="text-sm text-gray-600">Carregando painel...</p>
                            </div>
                          </div>
                        }
                      >
                        <AdminDashboard />
                      </Suspense>
                    }
                  />

                  <Route
                    path="/blocked"
                    element={<BlockedPage />}
                  />

                  <Route
                    path="/booking/:id"
                    element={<BookingPage />}
                  />

                  <Route
                    path="/booking/:id/af"
                    element={<BookingSimplePage />}
                  />

                  <Route
                    path="/booking/:id/chat"
                    element={<BookingChatPage />}
                  />

                  <Route path="/success" element={<Success />} />
                  <Route path="/registration-success" element={<RegistrationSuccess />} />
                  <Route path="/registrationfree-success" element={<RegistrationFreeSuccess />} />
                  <Route path="/privacy" element={<PrivacyPolicyPage />} />
                  <Route path="/terms" element={<TermsOfServicePage />} />
                  <Route path="/data-deletion" element={<DataDeletionPage />} />

                  {/* Rota dinâmica para agendamento direto */}
                  <Route path="/:slug" element={<EstablishmentDirectBooking />} />

                  <Route path="*" element={<NotFound />} />
              </Routes>
            </Router>
    </div>
  );
}

export default App;