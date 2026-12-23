"""Read-only JSON Lines v1 example. Python 3, Fxtive 0.11, Node 24."""
import json
from pathlib import Path
import subprocess
import sys


def main(binary, directory, question):
    with subprocess.Popen([str(Path(binary).resolve()), 'commands', directory],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding='utf-8') as process:
        def execute(operation, **fields):
            message = dict(v=1, request=operation, op=operation, **fields)
            process.stdin.write(json.dumps(message) + '\n')
            process.stdin.flush()
            line = process.stdout.readline()
            if not line:
                raise RuntimeError('Fxtive exited')
            reply = json.loads(line)
            if reply['v'] != 1 or reply['request'] != operation:
                raise ValueError('Unexpected response')
            if not reply['ok']:
                raise ValueError(reply['error'])
            return reply['result']

        try:
            info = execute('init')
            if 'context' not in info['operations']:
                raise RuntimeError('No context command')
            result = execute('context', text=question, budget='small')
            print(info['projects'][0]['name'], '·', result['scanned'], 'tutkittu')
            for item in result['picks']:
                print(item['name'], '·', item['reason'], '·', item['bytes'], 'tavua')
        finally:
            process.stdin.close()
        if process.wait(timeout=10) != 0:
            raise RuntimeError('Fxtive failed')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit('python3 examples/command_client.py ./fxtive PROJECT "PULSE-01"')
    main(*sys.argv[1:])
