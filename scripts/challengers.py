"""Compare fixed, pre-specified models on two walk-forward seasons. No web access."""
import json
from pathlib import Path
import subprocess
import numpy as np
import xgboost as xgb
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]


def compact(tree):
    if 'leaf' in tree:
        return tree['leaf']
    left, right = tree['children']
    assert tree['yes'] == left['nodeid'] and tree['no'] == right['nodeid']
    return [int(tree['split'][1:]), tree['split_condition'], compact(left), compact(right)]


def train(features, targets, test, base):
    # Standardize without learning anything about the holdout season.
    scaler = StandardScaler().fit(features)
    lr = LogisticRegression(C=.025, max_iter=500).fit(scaler.transform(features), targets)
    weights = lr.coef_[0]/scaler.scale_
    bias = lr.intercept_[0] - scaler.mean_@weights
    trees = xgb.XGBClassifier(n_estimators=100, max_depth=2, learning_rate=.06,
                              reg_lambda=6, min_child_weight=35, base_score=.5,
                              n_jobs=2, random_state=153, tree_method='hist')
    trees.fit(features, targets)
    linear = lr.predict_proba(scaler.transform(test))[:, 1]
    boosted = trees.predict_proba(test)[:, 1].astype(float)
    blend = .5 * linear + .25 * base + .25 * boosted
    model = dict(weights=weights.tolist(), bias=bias, initial=0,
                 trees=[compact(json.loads(t)) for t in trees.get_booster().get_dump(dump_format='json')])
    return model, dict(linear=linear, boosted=boosted, blend=blend)


def main():
    data = json.loads(subprocess.check_output(['node', 'scripts/context_rows.js'], cwd=ROOT))
    rows = data.pop('rows')
    seasons = np.array([r['year'] for r in rows])
    y = np.array([r['target'] for r in rows])
    x = np.array([r['f'] for r in rows])
    assert np.isfinite(x).all()
    models = {}
    tested = []
    for year in [2025, 2026]:
        earlier, test = seasons < year, seasons == year
        subset = [r for r in rows if r['year'] == year]
        base = np.array([r['baseline'] for r in subset])
        models[year], preds = train(x[earlier], y[earlier], x[test], base)
        for i, row in enumerate(subset):
            tested.append(dict(**row, expected={k: v[i] for k, v in preds.items()}))
    payload = dict(data=data, models=models, tested=tested)
    subprocess.run(['node', 'scripts/verify_challengers.js'], input=json.dumps(payload).encode(),
                   cwd=ROOT, check=True)


if __name__ == '__main__':
    main()
