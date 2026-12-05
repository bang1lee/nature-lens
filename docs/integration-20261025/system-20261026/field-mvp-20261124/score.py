"""Score a dated audit. Optionally remeasure geometry and accessibility from a fresh browser report."""
import argparse
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def summarize_quality(report):
    interactions = report['interactions']
    choices = {
        str(row['width']): {
            'additionalTaps': row['revealTaps'],
            'secondApplied': any(item['width'] == row['width'] and item['passed']
                                 and item['name'] == 'alternative candidate applies to unconfirmed record'
                                 for item in interactions),
            'controls': row['controls'],
        } for row in report['candidateChoices']
    }
    screens = report['screens']
    errors = {key: len(report[key]) for key in ('consoleErrors', 'pageErrors', 'httpErrors', 'failures')}
    errors['axe'] = sum(len(s['violations']) for s in screens)
    errors['overflow'] = sum(max(s['geometry']['documentWidth'], s['geometry']['bodyWidth'])
                             > s['geometry']['viewport'] for s in screens)
    quality = {'screens': len(screens), 'successfulInteractions': sum(i['passed'] for i in interactions),
               'errors': sum(errors.values()), 'errorCounts': errors}
    return {'choices': choices, 'quality': quality}


def passed(gate, run, column):
    key = gate[column]
    if key in ('missing', 'unreleased', 'unverified'):
        return False
    if key == 'geometry':
        result = run['choices']
        return set(result) == {'320', '390'} and all(
            row['additionalTaps'] == 0 and row['secondApplied'] and len(row['controls']) >= 2
            and all(0 <= b['top'] < b['bottom'] <= 844 and 0 <= b['left'] < b['right'] <= int(width)
                    for b in row['controls'][:2])
            for width, row in result.items())
    if key == 'access':
        checks = run['quality']
        return checks['screens'] == 18 and checks['successfulInteractions'] == 16 and checks['errors'] == 0
    receipt = run['checks'].get(key, {})
    return receipt.get('passed') is True and bool(receipt.get('evidence'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quality-report', type=Path, help='report.json from npm run measure:reference')
    args = parser.parse_args()
    with (ROOT / 'gates.csv').open(encoding='utf-8', newline='') as source:
        gates = list(csv.DictReader(source))
    if len({g['id'] for g in gates}) != len(gates) or sum(int(g['points']) for g in gates) != 100:
        raise ValueError('판정 항목 또는 총 배점 오류')
    runs = json.loads((ROOT / 'evidence.json').read_text(encoding='utf-8'))
    if args.quality_report:
        report = json.loads(args.quality_report.read_text(encoding='utf-8'))
        runs['current'].update(summarize_quality(report))
    for column in ['baseline', 'current']:
        achieved = [g for g in gates if passed(g, runs[column], column)]
        score = sum(int(g['points']) for g in achieved)
        print(f"{column}: {score}/100 ({len(achieved)}/{len(gates)})")
        print('  미충족:', ', '.join(g['id'] for g in gates if g not in achieved))
