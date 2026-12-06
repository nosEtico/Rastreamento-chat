# HANDVERSE — Android

Aplicativo de rastreamento de mãos com MediaPipe Tasks Vision e Three.js, preparado para gerar APK Android via GitHub Actions.

## Recursos
- Rastreamento de até duas mãos e 21 landmarks por mão.
- Classificação básica de mão aberta, punho, indicador e sinal de dois dedos.
- Visualização 3D com cubo holográfico.
- Botão para ocultar/mostrar o cubo sem parar a câmera.
- Métricas de FPS, latência estimada e quantidade de mãos.
- Ajuste de sensibilidade, espelhamento e visualização dos pontos.

## Rodar para desenvolvimento
Requer Node.js 20+:
```bash
npm install
npm run dev
```

## Gerar APK pelo GitHub
1. Crie um repositório GitHub e envie todos os arquivos deste projeto.
2. Abra a aba **Actions**.
3. Execute **Build HANDVERSE APK** (ou faça push na branch main).
4. Abra a execução concluída e baixe o artefato **HANDVERSE-debug-apk**.
5. Extraia o APK e instale no Android.

## Observações
- O primeiro uso precisa de internet para baixar o modelo de visão computacional do MediaPipe.
- O processamento da câmera é local; o vídeo não é enviado a um servidor.
- O APK gerado pelo workflow é de depuração (debug), adequado para testes e instalação manual.
- A permissão de câmera é solicitada pelo Android/WebView. Se o dispositivo bloquear a permissão, habilite-a nas configurações do app.
