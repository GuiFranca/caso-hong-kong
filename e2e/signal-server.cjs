// Servidor de sinalização PeerJS local, só para testes (produção usa 0.peerjs.com).
const { PeerServer } = require('peer');
PeerServer({ port: 9000, path: '/', host: '127.0.0.1' }, () => console.log('peer server on 127.0.0.1:9000'));
