# Publicar o Meu Rateio na Google Play Store — Capacitor 8 + anúncios

## Contexto

O app é um SPA React 19 + Vite 8 (PWA) publicado em `https://meurateio.vercel.app/`, com autenticação Neon Auth (Better Auth) e dados via Neon Data API. O objetivo é distribuir o app na Play Store como aplicativo Android nativo e monetizar com anúncios, mantendo o uso gratuito.

Decisões tomadas com o usuário:

| Item | Decisão |
|------|---------|
| Modo Android | **Remote URL**: o WebView carrega o site da Vercel (origem first-party, cookie do Neon Auth continua funcionando) |
| Login Google | **Deve funcionar na v1** |
| Package name | `io.github.lucasmm96.rateio` (permanente) |
| Nome de exibição | `Meu Rateio` |
| Conta Play Console | Ainda não existe; será **pessoal (CPF)** |
| Target SDK | 36 (obrigatório para novos apps desde 31/08/2026) → **Capacitor 8.x** |
| Modelo | **Gratuito com anúncios** |
| Anúncios no app | **Moderado**: banner em Home, Dashboard e Detalhe do rateio; interstitial só após salvar despesa/reembolso/rateio, máx. 1 a cada 5 min |
| Anúncios no site | **AdSense**, restrito a páginas públicas na v1; telas autenticadas ficam sem anúncios |
| Consentimento | **Google UMP + anúncios personalizados** quando houver consentimento; fallback não personalizado (`npa`) |
| Momento | Anúncios **já na v1** |

### Descobertas técnicas que definem a arquitetura

1. **OAuth Google não pode ser feito por deep link com handoff de sessão.** Em `node_modules/@neondatabase/auth/node_modules/better-auth/dist/api/routes/callback.mjs:199-210`, o callback grava o cookie no host do Neon Auth e redireciona. O WebView não compartilha o cookie jar do navegador do sistema. Não existe "session verifier" no Better Auth.
2. **Better Auth suporta login social por ID token**: `sign-in.mjs:60-90` aceita `idToken: { token }` para Google (`:154-193`). Caminho correto: Google Sign-In nativo gera o ID token; o WebView troca por sessão.
3. **Cookies do Neon Auth serão third-party no WebView**. O Android WebView bloqueia third-party cookies por padrão; é obrigatório habilitar em `MainActivity.java`, senão login por e-mail/senha e persistência falham.
4. **Service worker do site roda no WebView** (modo remote). O reload em `src/main.tsx:23-37` pode interromper formulários; será limitado ao web.
5. **Plugins de anúncio compatíveis com Capacitor 8** (verificado no npm em 2026-11-25): `@capacitor-community/admob@8.4.2` (Node ≥22) e `@capgo/capacitor-admob@8.2.13` (peer `@capacitor/core >=8`). Usar `@capacitor-community/admob`.
6. **AdSense exige conteúdo público.** O site hoje só tem login/cadastro/termos/privacidade como páginas públicas; um site atrás de login tende a ser reprovado por "conteúdo de baixo valor". Por isso a v1 inclui uma **landing pública em `/`** para usuários deslogados.

---

## Fase 0 — Pré-requisitos (fora do código)

1. Criar conta em `play.google.com/console` (taxa única US$ 25), verificar identidade.
   - Conta pessoal nova: regra de **teste fechado com 12 testadores por 14 dias contínuos** antes de solicitar produção. Confirmar a regra vigente no console ao criar a conta.
2. Instalar Android Studio com JDK 21, SDK Platform 36, Build-Tools 36.x, Platform-Tools e Emulator.
3. Confirmar `Deployment Protection` da Vercel **desligada** em produção.
4. Criar **conta demo** com dados de exemplo para o revisor da Play.
5. Criar conta **Google AdMob** (gratuita) e conta **Google AdSense** (gratuita).
   - AdMob: dados fiscais e de pagamento; pagamentos só acima do limite mínimo (US$ 100 ou equivalente).
   - AdSense: solicitar revisão do site `https://meurateio.vercel.app` **depois** de publicar a landing pública.

---

## Fase 1 — Setup Capacitor

### 1.1 Dependências

```powershell
npm install @capacitor/core@^8 @capacitor/android@^8 @capacitor/app@^8 `
  @capacitor/browser@^8 @capacitor/filesystem@^8 @capacitor/share@^8 `
  @capacitor/status-bar@^8 @capacitor/splash-screen@^8 `
  @capacitor-community/admob@^8
npm install -D @capacitor/cli@^8 @capacitor/assets@^4
```

Plugin de Google Sign-In (validar suporte a Capacitor 8 na instalação):
`@capgo/capacitor-social-login` **ou** `@capawesome/capacitor-google-sign-in`.

### 1.2 Projeto Android

```powershell
npx cap init "Meu Rateio" io.github.lucasmm96.rateio --web-dir dist
npx cap add android
```

### 1.3 `capacitor.config.ts` (novo, raiz)

```ts
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.lucasmm96.rateio',
  appName: 'Meu Rateio',
  webDir: 'dist',
  server: {
    url: 'https://meurateio.vercel.app',
    cleartext: false,
    androidScheme: 'https',
    errorPath: 'offline.html',
    allowNavigation: ['meurateio.vercel.app'],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: { style: 'DARK', overlaysWebView: true },
  },
}

export default config
```

Incluir `capacitor.config.ts` no `include` de `tsconfig.node.json`.

### 1.4 Scripts em `package.json`

```json
"android:sync": "npm run build && cap sync android",
"android:open": "cap open android",
"android:run": "npm run build && cap sync android && cap run android",
"android:bundle": "npm run build && cap sync android && cd android && gradlew.bat bundleRelease"
```

### 1.5 SDK 36

`android/variables.gradle`: `minSdkVersion = 24`, `compileSdkVersion = 36`, `targetSdkVersion = 36`.
`android/app/build.gradle`: `namespace` e `applicationId` = `io.github.lucasmm96.rateio`, `versionCode 1`, `versionName "1.0.0"`.

---

## Fase 2 — Ajustes de código para o nativo

### 2.1 Google Sign-In nativo + troca por ID token

**`src/db/auth.ts`**:

```ts
import { Capacitor } from '@capacitor/core'

export async function signInWithGoogle() {
  if (Capacitor.isNativePlatform()) {
    const result = await GoogleSignIn.signIn({ serverClientId: '<WEB_CLIENT_ID>' })
    return neon.auth.signIn.social({
      provider: 'google',
      idToken: { token: result.idToken },
    })
  }
  return neon.auth.signIn.social({
    provider: 'google',
    callbackURL: import.meta.env.BASE_URL,
  })
}
```

- O ID token tem `aud` = **Web client ID** (`serverClientId`), o mesmo configurado no Neon Auth.
- Ajustar `src/routes/Login.tsx`/`Cadastro.tsx` para usar `finally` no loading, pois o fluxo nativo abre UI externa.
- **Spike obrigatório**: em dispositivo real, testar `GoogleSignIn.signIn` → `signIn.social(idToken)` → `useUser()` → matar/reabrir com sessão ativa. Se o Neon Auth hospedado rejeitar `idToken`, ocultar Google no Android na v1 e escalar com o suporte.

### 2.2 Cookies third-party no WebView

`android/app/src/main/java/io/github/lucasmm96/rateio/MainActivity.java`, após `super.onCreate`:

```java
import android.webkit.CookieManager;

CookieManager.getInstance().setAcceptThirdPartyCookies(getBridge().getWebView(), true);
```

Sem isso, `getSession()` não envia o cookie para `*.neon.tech` e o app fica preso em `/login`.
Fallback: proxy same-origin do auth via `vercel.json` (`/api/auth/*` → Neon Auth).

### 2.3 Exportação XLSX

**`src/lib/baixar-xlsx.ts`** — branch nativo com `Filesystem` + `Share`:

```ts
if (Capacitor.isNativePlatform()) {
  const { uri } = await Filesystem.writeFile({
    path: nomeArquivo,
    data: toBase64(buffer as ArrayBuffer),
    directory: Directory.Cache,
  })
  await Share.share({ title: nomeArquivo, dialogTitle: 'Compartilhar planilha', files: [uri] })
  return
}
```

Manter o caminho web (blob + `<a download>`). Chamador em `src/routes/DetalheRateio.tsx:737-752` não muda.

### 2.4 Links externos

Novo `src/lib/links-externos.ts` com `Browser.open({ url })` quando `Capacitor.isNativePlatform()`. Aplicar em:
- `src/components/LinksList.tsx:117-124`
- `src/routes/Configuracoes.tsx:151-159` e `:291-299`

### 2.5 Botão voltar físico e bootstrap nativo

Novo `src/lib/native.ts`, chamado em `src/main.tsx`:

- `App.addListener('backButton')`: `history.state.idx > 0` → `history.back()`; rota ≠ `/` → `replace('/')`; raiz → `App.exitApp()`.
- `SplashScreen.hide()` e `StatusBar.setOverlaysWebView({ overlay: true })`.
- Sincronizar `StatusBar.setStyle` com o tema em `src/components/ThemeProvider.tsx`.

### 2.6 Safe area

Em `src/styles/globals.css`:

```css
.pt-safe { padding-top: env(safe-area-inset-top); }
.pb-safe { padding-bottom: env(safe-area-inset-bottom); }
.pb-safe-6 { padding-bottom: calc(1.5rem + env(safe-area-inset-bottom)); }
.pb-safe-banner { padding-bottom: calc(7rem + env(safe-area-inset-bottom)); }
```

Aplicar:
- `src/components/ui/Header.tsx:13` → `pt-safe`
- `src/routes/Login.tsx:39`, `src/routes/Cadastro.tsx:55` → `pt-safe`
- `src/routes/NovaDespesa.tsx:242`, `NovoRateio.tsx:223`, `NovoReembolso.tsx:308` → `pb-safe-6`
- `EsqueciSenha.tsx:35` e `RedefinirSenha.tsx:56,73` passam a funcionar com os utilitários.

`BottomNav.tsx`, `FAB.tsx` e `DetalheRateio.tsx:967` já usam `env()` diretamente.

### 2.7 Service worker no WebView

Em `src/main.tsx:23-26`:

```ts
if (!Capacitor.isNativePlatform()) {
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload())
}
```

### 2.8 Offline

Criar `public/offline.html` (copiado para `dist/`), com mensagem e botão "Tentar novamente". Usado por `server.errorPath`.

### 2.9 Exclusão de conta (exigência da Play)

- Nova rota pública `/excluir-conta` (`src/routes/ExcluirConta.tsx`), registrada em `src/App.tsx`, com processo e canal (mailto/formulário). A Play exige URL web de exclusão.
- Botão "Excluir conta" em `src/routes/Perfil.tsx` com confirmação; na v1 pode abrir o fluxo de solicitação. Exclusão automatizada fica como follow-up (RPC `SECURITY DEFINER` e/ou função serverless com chave de admin).
- Atualizar `src/routes/Privacidade.tsx` (ver Fase 8).

### 2.10 Inicialização de anúncios (AdMob)

Novo `src/lib/ads.ts` (wrapper único; nenhum outro arquivo chama o plugin diretamente):

```ts
import { AdMob, BannerAdPosition, BannerAdSize } from '@capacitor-community/admob'
import { Capacitor } from '@capacitor/core'

export const AD_UNITS = import.meta.env.DEV
  ? {
      banner: 'ca-app-pub-3940256099942544/6300978111',
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
    }
  : {
      banner: import.meta.env.VITE_ADMOB_BANNER_ID,
      interstitial: import.meta.env.VITE_ADMOB_INTERSTITIAL_ID,
    }

let initialized = false
let personalized = true

export async function initAds(): Promise<void> {
  if (!Capacitor.isNativePlatform() || initialized) return
  await AdMob.initialize({ initializeForTesting: import.meta.env.DEV })
  const consent = await AdMob.requestConsentInfo()
  if (consent.isConsentFormAvailable && consent.status === 'REQUIRED') {
    await AdMob.showConsentForm()
  }
  personalized = !(consent.status === 'REQUIRED' && consent.canRequestAds === false)
  initialized = true
}
```

- Chamar `initAds()` em `src/lib/native.ts`, depois do splash.
- App ID do AdMob no `AndroidManifest.xml`:
  ```xml
  <meta-data
    android:name="com.google.android.gms.ads.APPLICATION_ID"
    android:value="ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY" />
  ```
  Usar o App ID de teste `ca-app-pub-3940256099942544~3347511713` em debug (manifest de debug ou `manifestPlaceholders` por buildType).
- Expor "Preferências de anúncios" em `src/routes/Configuracoes.tsx` chamando `AdMob.showPrivacyOptionsForm()` quando disponível.

### 2.11 Banner (Home, Dashboard, Detalhe do rateio)

Novo `src/components/ads/BannerAd.tsx`:

- Ao montar: `AdMob.showBanner({ adId: AD_UNITS.banner, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 64, npa: !personalized })`.
- Ao desmontar: `AdMob.hideBanner()`.
- Adicionar/remover a classe `has-banner-ad` no `<body>`; o CSS aumenta o padding inferior do conteúdo (`pb-safe-banner`) para o banner não cobrir a lista nem o FAB.
- `margin: 64` posiciona o banner logo acima da `BottomNav` (`h-16`); o `env(safe-area-inset-bottom)` continua na nav.
- Usar apenas nas rotas Home, Dashboard e DetalheRateio. **Nunca** em login, cadastro, formulários, modais, Memória de Cálculo ou Perfil.
- Se o preenchimento falhar, esconder silenciosamente, sem deslocar layout.

### 2.12 Interstitial (ações concluídas)

Em `src/lib/ads.ts`:

```ts
let lastInterstitial = 0

export async function maybeShowInterstitial(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !initialized) return
  if (Date.now() - lastInterstitial < 5 * 60 * 1000) return
  try {
    await AdMob.prepareInterstitial({ adId: AD_UNITS.interstitial, npa: !personalized })
    await AdMob.showInterstitial()
    lastInterstitial = Date.now()
  } catch {
    // sem preenchimento ou offline: seguir sem anúncio
  }
}
```

- Chamar **somente após sucesso** em `NovaDespesa.tsx`, `NovoReembolso.tsx` e `NovoRateio.tsx`, antes de navegar de volta.
- Nunca na abertura do app, na saída, sobre modais ou durante o preenchimento.
- Respeitar o cap de 5 minutos e não mostrar offline.

### 2.13 Anúncios no site (AdSense)

- **Landing pública em `/`** para usuários deslogados (`src/routes/Landing.tsx`): explica o que é rateio, correção por IPCA, exportação XLSX e privacidade; CTA para `/login` e `/cadastro`. Ajustar `src/App.tsx` para renderizar Landing quando não houver usuário, e Home quando houver. Isso melhora a aprovação do AdSense e a percepção de "app com conteúdo" na Play.
- Novo `src/components/ads/AdSenseSlot.tsx`: renderiza `<ins className="adsbygoogle">` e chama `(window.adsbygoogle = window.adsbygoogle || []).push({})` no `useEffect`; carrega o script do AdSense uma única vez; só em `import.meta.env.PROD` e com consentimento.
- **Escopo v1**: anúncio apenas na landing pública. Telas autenticadas (Home, Dashboard, Detalhe) ficam sem AdSense para reduzir risco de política e preservar confiança em telas financeiras.
- **Gate**: se o AdSense reprovar o site, o site fica sem anúncios; o AdMob no app não é afetado.
- `public/ads.txt` (AdSense) e `public/app-ads.txt` (AdMob), ambos na raiz do domínio:
  ```text
  google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0
  ```
- Consentimento web: ativar o Google CMP (Privacy & messaging) no AdSense; para o Brasil, aviso LGPD com opção de anúncios não personalizados e link para as configurações de anúncios do Google.

---

## Fase 3 — Ícones, splash e tema

1. Criar `assets/` na raiz:
   - `icon-only.png` 1024×1024
   - `icon-foreground.png` 1024×1024 (logo dentro de 66% de safe zone)
   - `icon-background.png` 1024×1024 sólido `#00A868`
   - `splash.png` e `splash-dark.png` 2732×2732
   - Base: `public/icons/android-chrome-512x512.png`; gerar também um ícone 512×512 **quadrado** para a Play.
2. Gerar recursos:

```powershell
npx @capacitor/assets generate --android `
  --iconBackgroundColor "#00A868" --iconBackgroundColorDark "#0F172A" `
  --splashBackgroundColor "#FFFFFF" --splashBackgroundColorDark "#0F172A"
```

3. Conferir splash Android 12+ em `android/app/src/main/res/values-v31/styles.xml`.

---

## Fase 4 — Assinatura e build

1. Criar upload key (guardar `.jks` e senhas fora do repo):

```powershell
keytool -genkeypair -v -keystore "$env:USERPROFILE\rateio-upload.jks" `
  -alias rateio -keyalg RSA -keysize 2048 -validity 10000
```

2. `android/keystore.properties` (não commitar; adicionar `*.jks`, `*.keystore`, `android/keystore.properties` ao `.gitignore`).
3. `android/app/build.gradle`: `signingConfigs.release` lendo `keystore.properties`; `buildTypes.release.signingConfig = signingConfigs.release`.
4. `AndroidManifest.xml`: `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`.
5. Build:

```powershell
npm run build
npx cap sync android
cd android
.\gradlew.bat clean bundleRelease
```

Saída: `android/app/build/outputs/bundle/release/app-release.aab`.

---

## Fase 5 — Configuração Google Cloud, Neon Auth e AdMob/AdSense

1. **Google Cloud Console**
   - Manter o cliente **Web application** existente (usado pelo Neon Auth).
   - Criar cliente **Android** com package `io.github.lucasmm96.rateio` e SHA-1 de: keystore de debug, upload key e **app signing key do Play** (disponível após o primeiro upload).
   - `serverClientId` do plugin = **Web client ID**.
2. **Neon Console → Auth**
   - Google provider habilitado com o Web client ID/secret atuais.
   - Trusted origins/redirects: `https://meurateio.vercel.app` e `http://localhost:5173`.
   - Verificar o branch de `idToken` (spike 2.1).
3. **AdMob**
   - Registrar o app `io.github.lucasmm96.rateio` (pode ser antes da publicação).
   - Criar unidades: banner adaptativo e interstitial. Guardar os IDs em `VITE_ADMOB_BANNER_ID` / `VITE_ADMOB_INTERSTITIAL_ID` no build (não são segredos).
   - Após publicar, vincular a ficha da Play e verificar o `app-ads.txt`.
   - Cadastrar dispositivos de teste e usar sempre os IDs de teste em desenvolvimento.
4. **AdSense**
   - Publicar a landing pública primeiro; então solicitar revisão do site.
   - Ativar Google CMP e criar o bloco de anúncio da landing.
   - Publicar `ads.txt`.
5. **App Links (opcional, reset de senha)**
   - `public/.well-known/assetlinks.json` com `package_name` e SHA-256 das chaves.
   - Intent-filter `https://meurateio.vercel.app/redefinir-senha` no `AndroidManifest.xml`.
   - Se o e-mail do Neon Auth não puder apontar para essa URL, o reset abre no navegador — aceitável na v1.

---

## Fase 6 — Play Console

1. Criar app: nome `Meu Rateio`, idioma pt-BR, gratuito.
2. Ficha da loja:
   - Título ≤ 30 caracteres (ex.: `Meu Rateio` ou `Meu Rateio: Despesas`).
   - Descrição curta ≤ 80 e completa ≤ 4000.
   - Ícone 512×512 quadrado, feature graphic 1024×500 sem transparência, 2–8 screenshots sem dados reais.
   - Política de privacidade: `https://meurateio.vercel.app/privacidade`.
   - Site do desenvolvedor: `https://meurateio.vercel.app` (necessário para o `app-ads.txt`).
3. **App access**: informar que exige login e fornecer a conta demo.
4. **Anúncios**: declarar **"Contém anúncios"**.
5. **Data safety**:
   - Dados pessoais: nome e e-mail.
   - Financeiros: despesas/reembolsos informados pelo usuário.
   - Atividade no app: conteúdo gerado (links, descrições).
   - **IDs de dispositivo ou outros IDs**: Advertising ID (AdMob).
   - **Compartilhamento com terceiros**: sim, para publicidade (Google AdMob).
   - Tráfego criptografado: sim.
   - Exclusão de dados: sim, com a URL `/excluir-conta`.
6. Declarar que o app **não** é produto financeiro (não movimenta dinheiro, não oferece crédito).
7. Classificação de conteúdo: questionário; público-alvo 18+.
8. **Teste fechado**: track com 12+ e-mails, 14 dias contínuos, corrigir feedback.
9. Solicitar produção; revisão; rollout escalonado 20% → 50% → 100%.

---

## Fase 7 — Verificação

### Web (sem regressão)

```powershell
npm run test
npm run lint
npm run build
```

Validar login e-mail/senha, Google web, XLSX por download, links externos, reset e landing pública.

### Android

```powershell
npm run android:sync
npx cap open android   # ou npx cap run android
```

Matriz mínima em dispositivo real:
1. Instalação limpa, splash, carregamento do site.
2. Login e-mail/senha; sessão persiste após matar/reabrir.
3. Google Sign-In nativo; sessão persiste; cancelamento não trava o botão.
4. Exportar XLSX → share sheet → salvar/abrir.
5. Links externos abrem no navegador e voltam ao app.
6. Back físico: rota profunda volta; raiz sai.
7. Safe area com gestos e com 3 botões.
8. Dark mode: status bar e splash corretos.
9. Modo avião: `offline.html` sem crash; anúncios não quebram a tela.
10. Banner aparece em Home/Dashboard/Detalhe, acima da BottomNav, sem cobrir conteúdo/FAB.
11. Banner **não** aparece em login, cadastro, formulários, modais, Memória e Perfil.
12. Interstitial aparece no máximo 1 vez a cada 5 min e nunca durante preenchimento.
13. Formulário de consentimento UMP aparece quando aplicável; recusa mantém o app funcional com anúncios não personalizados.
14. Logs: `adb logcat -s Capacitor:V Capacitor/Console:V`.

### Anúncios em produção

- Subir o AAB no **internal testing** e instalar pelo link da Play.
- Adicionar o SHA-1 do **Play App Signing** ao cliente Android no Google Cloud.
- Testar com conta Google de teste e conta demo.
- Verificar `https://meurateio.vercel.app/app-ads.txt` e `https://meurateio.vercel.app/ads.txt` (HTTP 200, conteúdo correto).
- Testar a landing com AdSense em janela anônima; validar o CMP.
- **Nunca clicar em anúncios reais** durante testes; usar IDs de teste/dispositivos de teste.

---

## Fase 8 — Política de privacidade e LGPD

Atualizar `src/routes/Privacidade.tsx` para cobrir:
- Dados coletados: nome, e-mail, dados financeiros informados, links e descrições.
- Operadores: Neon (banco/auth), Vercel (hospedagem), Google (OAuth, AdMob, AdSense).
- **Publicidade**: Advertising ID no app; cookies e identificadores no site; anúncios personalizados mediante consentimento; opção de não personalizados; links para as configurações de anúncios do Google.
- Base legal LGPD, retenção, direitos do titular, contato e exclusão de conta.
- Direito de revogar consentimento (app: Preferências de anúncios; site: CMP/aviso).

---

## Riscos e mitigações

| Risco | Mitigação |
|-------|-----------|
| Neon Auth rejeitar `idToken` no serviço hospedado | Spike 2.1 antes de tudo. Fallback: ocultar Google no Android na v1. |
| Cookie third-party bloqueado no WebView | `setAcceptThirdPartyCookies(true)` no `MainActivity`; fallback proxy same-origin. |
| **AdSense reprovar o site** (login wall / conteúdo de baixo valor) | Landing pública com conteúdo real antes de solicitar; se reprovar, site fica sem anúncios e o AdMob segue no app. |
| Política de anúncios disruptivos da Play | Banner só em 3 telas, interstitial só após ação concluída e com cap de 5 min; nunca na abertura/saída. |
| Suspensão do AdMob por tráfego inválido | Usar IDs de teste em dev, cadastrar dispositivos de teste, nunca clicar nos próprios anúncios, não incentivar cliques. |
| Consentimento LGPD/GDPR inadequado | UMP + fallback `npa`; CMP no site; política de privacidade detalhada; opção de revogar. |
| Receita baixa / expectativa | eCPMs no Brasil são modestos; receita cresce com DAU. Tratar anúncios como receita incremental, não como meta principal no início. |
| `app-ads.txt` demorar a verificar | Publicar antes do lançamento; conferir HTTP 200 e o site do desenvolvedor na ficha da Play. |
| Play rejeitar por "funcionalidade mínima" | Destacar integrações nativas (share, browser, back, splash, offline) e landing pública com conteúdo. |
| Dependência total de rede | `offline.html`, mensagens de erro/retry; bundle local fica como evolução futura. |
| Deploy web quebrar APK antigo | Manter contrato dos plugins estável e testar o site novo contra o APK vigente. |
| Perda da upload key | Backup do `.jks`/senhas; Play App Signing protege a chave de assinatura. |
| Prazo da conta pessoal | Iniciar conta e teste fechado cedo: 14 dias + revisão podem levar 3–4 semanas. |

---

## Ordem sugerida

1. **Semana 0**: conta Play Console, Android Studio/SDK 36, AdMob/AdSense, política de privacidade, `/excluir-conta`, conta demo, landing pública.
2. **Semana 1**: Fase 1 (Capacitor) + Fase 2 (auth nativo, cookie, XLSX, links, back, safe area, offline) + deploy Vercel + spike do Google Sign-In.
3. **Semana 2**: AdMob (banner, interstitial, consentimento), AdSense na landing, `ads.txt`/`app-ads.txt`, assets, assinatura, AAB, internal testing.
4. **Semanas 3–4**: teste fechado com 12 testadores por 14 dias; corrigir feedback e política de anúncios.
5. **Semana 5**: solicitar produção, revisão e rollout escalonado.

## Arquivos críticos

- `capacitor.config.ts` (novo)
- `src/lib/native.ts` (novo), `src/lib/links-externos.ts` (novo), `src/lib/ads.ts` (novo)
- `src/components/ads/BannerAd.tsx` (novo), `src/components/ads/AdSenseSlot.tsx` (novo)
- `src/routes/Landing.tsx` (novo), `public/offline.html` (novo)
- `public/ads.txt` (novo), `public/app-ads.txt` (novo)
- `src/db/auth.ts`, `src/lib/baixar-xlsx.ts`, `src/main.tsx`, `src/components/ThemeProvider.tsx`
- `src/App.tsx`, `src/routes/Perfil.tsx`, `src/routes/Privacidade.tsx`, `src/routes/ExcluirConta.tsx` (novo)
- `src/routes/NovaDespesa.tsx`, `src/routes/NovoReembolso.tsx`, `src/routes/NovoRateio.tsx` (interstitial)
- `android/app/src/main/java/io/github/lucasmm96/rateio/MainActivity.java`
- `android/app/src/main/AndroidManifest.xml`, `android/app/build.gradle`, `android/variables.gradle`
