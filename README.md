# Estação Íris

Jogo online de dedução em primeira pessoa para 3 a 10 jogadores por sala. A estação, os personagens e a criatura são renderizados em 3D com WebGL.

## Como jogar

1. Crie uma sala e copie o convite. Os outros jogadores entram pelo link ou pelo código de seis caracteres.
2. Com pelo menos três pessoas conectadas, o anfitrião pode iniciar. Uma pessoa recebe o papel de impostor e as demais são tripulantes.
3. Tripulantes restauram sistemas nos painéis indicados no mapa. O impostor pode invocar a criatura, mas não ataca diretamente e é imune a ela. A criatura segue os corredores e persegue apenas tripulantes.
4. Quando encontrar um rastro, denuncie para convocar uma reunião. Cada pessoa ativa pode votar uma vez ou pular. O Controle também permite convocar um alarme uma vez por jogador durante a rodada.
5. A tripulação ganha ao concluir as tarefas ou identificar o impostor. O impostor ganha se a criatura eliminar todos os tripulantes ou se o tempo se esgotar.

No teclado, use **WASD** ou as **setas** para andar, **Shift** para correr como tripulante, **E** para interagir, **M** para o mapa e **Q** para o rádio. Clique no cenário para usar o mouse e pressione **Esc** para liberar o cursor.

No celular, jogue na horizontal. Use o direcional virtual para andar e arraste o lado livre da cena para olhar. Segure **Correr** para avançar mais rápido ou toque para alternar a corrida. O rádio usa frases predefinidas.

## APK Android de teste

O app abre em tela cheia e usa o servidor online existente. O APK é compatível com Android 7.0 ou superior. Para compilar localmente, configure `ANDROID_HOME` e instale a plataforma Android 35, as Build Tools 35.0.0 e o JDK 21. Em seguida, execute `node android/build-apk.mjs` a partir do repositório. A chave de teste é gerada em `android/.build` e deve permanecer no computador de quem assina o APK.

## Servidor

Use Node.js 22 ou mais recente. O jogo não tem dependências de instalação.

```sh
npm test
npm start
```

Abra `http://localhost:10000`. A porta pode ser configurada pela variável `PORT`. O servidor mantém o estado das salas na memória e valida as ações de cada jogador. As salas são temporárias e desaparecem se o servidor reiniciar. O endpoint `/health` serve para conferir se o servidor está respondendo.
