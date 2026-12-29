// No test reaches the internet: every reader is tried on made-up pages.
import net from 'node:net';
globalThis.fetch = async u => { throw new Error(`a test asked for ${u}`); };
net.Socket.prototype.connect = function () { throw new Error('a test opened a connection'); };
