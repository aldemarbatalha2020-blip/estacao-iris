# O Sepulcro de Vharûn

Jogo online de terror e dedução em primeira pessoa para 3 a 10 jogadores por sala. A estação foi construída sobre o túmulo de Vharûn. Um impostor tenta romper o selo enquanto a tripulação restaura os sistemas e descobre quem está por trás da sabotagem. Os onze cenários, os personagens e a criatura são renderizados em 3D com WebGL.

## Como jogar

1. Crie uma conta com apelido e senha. No armário, estão disponíveis nove skins de tripulante e cinco skins de criatura, com prévia 3D antes de salvar. Crie uma sala, escolha uma das 11 fases e compartilhe o código de seis caracteres. Depois da rodada, o anfitrião pode repetir a fase ou avançar para a próxima.
2. Com pelo menos três pessoas conectadas, o anfitrião pode iniciar. Uma pessoa recebe o papel de impostor e as demais são tripulantes.
3. Tripulantes cooperam em 20 tarefas compartilhadas, visíveis no painel da partida. O impostor pode simular as tarefas, sabotar as luzes e romper o selo para invocar a criatura. Quando ela estiver visível de perto, o HUD indica perigo imediato; paredes continuam ocultando a posição da criatura. A tripulação pode restaurar as luzes no Controle.
4. Quando encontrar um rastro, denuncie para convocar uma reunião. Cada pessoa ativa pode votar uma vez ou pular. O Controle também permite convocar um alarme uma vez por jogador durante a rodada.
5. A partida dura até a tripulação terminar as 20 tarefas ou identificar o impostor, ou até a criatura eliminar todos os tripulantes. A votação da reunião tem o próprio prazo.

No teclado, use **WASD** ou as **setas** para andar, **Shift** para correr como tripulante, **Espaço** para pular, **C** ou **Ctrl** para agachar, **E** para interagir, **M** para o mapa e **Q** para o rádio. Clique no cenário para usar o mouse e pressione **Esc** para liberar o cursor.

No celular, jogue na horizontal. Use o direcional virtual para andar e arraste o lado livre da cena para olhar. Segure **Correr** para avançar mais rápido ou toque para alternar a corrida. Toque em **Pular** para saltar e em **Agachar** para alternar a postura. Antes de entrar na partida, toque em **Editar HUD** na tela inicial ou na sala para mover o direcional e os botões de correr, agachar, pular e interagir. Ajuste o tamanho e a opacidade de cada controle, use o layout canhoto ou restaure o padrão. O layout é salvo no navegador ou app em que foi editado. No iPhone e no iPad, abra o endereço HTTPS no Safari. O Safari também oferece a opção de adicionar o jogo à Tela de Início.

Durante a partida, toque em **Ligar mic.** e permita o acesso ao microfone para falar. Você pode ouvir jogadores vivos que estejam próximos e sem uma parede entre vocês, mesmo com seu microfone desligado. O servidor encaminha o áudio em tempo real e não grava as conversas. Use o rádio para enviar frases predefinidas.

## Áudio

O jogo tem trilha de suspense original e dinâmica, passos que mudam conforme a superfície e a forma de se mover, além de pulo, aterrissagem e ataque. No menu **Áudio**, ajuste trilha, efeitos e voz separadamente. O botão só mostra **Mic. ligado** depois que um pacote de áudio é captado e aceito pela sala. Ele fica verde mais forte enquanto você fala. Para que outro jogador o ouça, ambos devem estar vivos, perto e sem parede entre eles.

## Qualidade gráfica

Em **Gráficos**, na tela inicial ou na sala, escolha **Econômico**, **Equilibrado** ou **Alto**. A opção fica salva no navegador ou app em que foi escolhida. O perfil econômico reduz a resolução de renderização e a complexidade dos personagens. As regras e os mapas são iguais em todos os perfis.

## Onze mapas

1. Sepulcro Zero: cripta e laboratório.
2. Hospital Santa Bruma: macas, enfermarias e necrotério.
3. Fundição das Brasas: galpão de teto alto, fornalhas e trilhos.
4. Esgoto das Marés Mortas: tubulações baixas e comportas.
5. Hotel do Último Hóspede: quartos em alas espelhadas.
6. Mosteiro do Gelo Eterno: claustros e pátios nevados abertos.
7. Floresta dos Sussurros: mata fechada, trilhas e clareiras.
8. Aeródromo do Voo Perdido: avião, hangares e pista aberta.
9. Vila do Farol Afogado: cais, trapiches e farol.
10. Caverna do Osso Negro: bifurcações e galerias de cristais.
11. Catedral das Cinzas: nave alta, vitrais e altar.

## APK Android de teste

O app abre em tela cheia e usa o servidor online existente. O APK é compatível com Android 7.0 ou superior. Para compilar localmente, configure `ANDROID_HOME` e instale a plataforma Android 35, as Build Tools 35.0.0 e o JDK 21. Em seguida, execute `node android/build-apk.mjs` a partir do repositório. A chave de teste é gerada em `android/.build` e deve permanecer no computador de quem assina o APK.

## Servidor

Use Node.js 22.13 ou mais recente. No Windows, extraia o ZIP e abra **Testar no Windows.cmd**. Também é possível iniciar pelo terminal.

```sh
npm test
npm start
```

Abra `http://localhost:10000`. A porta pode ser configurada pela variável `PORT`. As salas são temporárias. Localmente, as contas ficam em `data/accounts.sqlite`. Para publicar no Render, instale as dependências com `npm ci`, defina o segredo `IRIS_DATABASE_URL` com a conexão PostgreSQL da base dedicada e inicie com `npm start`. O endpoint `/health` também verifica a conexão com o banco. As senhas são armazenadas como hashes scrypt com salt individual.

Para testar com três contas no mesmo computador, use perfis de navegador ou janelas privadas isoladas e entre na mesma sala. Para testar em outro dispositivo, use um endereço HTTPS confiável para habilitar o login e o microfone.
