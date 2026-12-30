#!/usr/bin/env python3
"""The proxy of mame-myapps.sh, between .spun and the test SPUNServer.

usage: myapps-test.py HOST PORT MODE LOG

It takes a free port of 127.0.0.1, prints "listening on 127.0.0.1:PORT",
passes each connection on to HOST:PORT, and writes each command line of the client and each error of the server, after
"< ", to LOG. MODE is:
  pass  nothing else
  old   a SPUNServer from before 1.0: it answers each 1.0 command itself with
        BadCommand_ERROR, and closes the connection at the third
  once  takes one connection, and refuses every later one
  drop  closes the first connection after the last block of the first zip,
        which the client has acknowledged. The ESP then opens a new one
"""
import re
import socket
import sys
import threading

NEW = ('SPAUTH', 'SPSIGN', 'SPHAVE', 'SPSYNC', 'SPADD', 'SPSTOP', 'SPVARS', 'SPMOTD')


def main(host, port, mode, log_path):
    log = open(log_path, 'a', buffering=1)
    state = {'dropped': False}

    def serve(client):
        upstream = socket.create_connection((host, port))
        for sock in (client, upstream):
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

        def close_both():
            for sock in (client, upstream):
                try:
                    sock.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                sock.close()

        def from_client():
            line = b''
            acks = None
            refused = 0
            try:
                while data := client.recv(4096):
                    line += data
                    keep = b''
                    while b'\n' in line:
                        raw, line = line.split(b'\n', 1)
                        command = raw.decode('latin-1').strip()
                        if command:
                            log.write(command + '\n')
                        if mode == 'old' and command.startswith(NEW):
                            client.sendall(b'BadCommand_ERROR\r\n')
                            log.write('< BadCommand_ERROR\n')
                            refused += 1
                            if refused == 3:
                                close_both()
                                return
                            continue
                        keep += raw + b'\n'
                        if command.startswith('GET '):
                            acks = 0
                        elif acks is not None and command.startswith('!'):
                            acks += 1
                    if mode == 'old':
                        data = keep
                    if data:
                        upstream.sendall(data)
                    # The test zips have one block: "!" asks for it, "!" acknowledges it
                    if mode == 'drop' and acks == 2 and not state['dropped']:
                        state['dropped'] = True
                        log.write('dropped\n')
                        close_both()
                        return
            except OSError:
                pass
            upstream.close()

        def from_server():
            try:
                while data := upstream.recv(4096):
                    if re.fullmatch(rb'[A-Za-z]+_ERROR\r\n', data):
                        log.write(f'< {data.decode("latin-1").strip()}\n')
                    client.sendall(data)
            except OSError:
                pass
            client.close()

        threading.Thread(target=from_client, daemon=True).start()
        threading.Thread(target=from_server, daemon=True).start()

    server = socket.socket()
    server.bind(('127.0.0.1', 0))
    server.listen()
    print(f'listening on 127.0.0.1:{server.getsockname()[1]}', flush=True)
    while True:
        client, _ = server.accept()
        serve(client)
        if mode == 'once':
            server.close()
            threading.Event().wait()


if __name__ == '__main__':
    if len(sys.argv) != 5 or sys.argv[3] not in ('pass', 'old', 'drop', 'once'):
        raise SystemExit(__doc__)
    main(sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4])
