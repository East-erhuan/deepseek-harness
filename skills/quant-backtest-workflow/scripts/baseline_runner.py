"""
Baseline runner template for Alpha158 factor comparison experiments.
Copy this file, modify the Handler class, and run to compare against Alpha158 baseline.

Usage: python baseline_runner.py
"""
import sys, os, numpy as np, pandas as pd, time
sys.path.insert(0, 'E:/HERMES DOC/quant/Qlib数据/qlib')
from qlib import init
from qlib.constant import REG_CN
init(provider_uri='~/.qlib/qlib_data/cn_data', region=REG_CN)
os.environ['MLFLOW_ALLOW_FILE_STORE'] = 'true'

from qlib.contrib.data.handler import Alpha158
from qlib.data.dataset import DatasetH
from qlib.contrib.strategy import TopkDropoutStrategy
from qlib.contrib.evaluate import backtest_daily
from qlib.contrib.model.gbdt import LGBModel


class MyHandler(Alpha158):
    """Override get_feature_config() to add custom factors"""
    def get_feature_config(self):
        exprs, names = super().get_feature_config()
        exprs = list(exprs)
        names = list(names)
        
        # Add your custom factors here
        exprs.extend([
            "Ref($close, 0) / Max($high, 60) - 1",  # pullback from 60d high
        ])
        names.extend(["my_factor_1"])
        
        return (exprs, names)


def run(HandlerClass, name):
    handler = HandlerClass(
        start_time='2008-01-01', end_time='2020-08-01',
        fit_start_time='2008-01-01', fit_end_time='2014-12-31',
        instruments='csi300'
    )
    dataset = DatasetH(
        handler=handler,
        segments={'train': ('2008-01-01', '2014-12-31'),
                  'valid': ('2015-01-01', '2016-12-31'),
                  'test':  ('2017-01-01', '2020-08-01')})
    
    n_feat = len([c for c in dataset.prepare('train').columns if c != 'label'])
    print(f"\n{'='*55}\n  {name}: {n_feat} features\n{'='*55}")
    
    model = LGBModel(loss='mse', learning_rate=0.042, num_leaves=210, max_depth=8,
                     subsample=0.879, colsample_bytree=0.888,
                     reg_alpha=205.7, reg_lambda=580.98, num_threads=4)
    model.fit(dataset)
    
    strategy = TopkDropoutStrategy(model=model, dataset=dataset, topk=50, n_drop=5)
    report, _ = backtest_daily(
        start_time='2017-01-01', end_time='2020-08-01',
        strategy=strategy, benchmark='SH000300'
    )
    
    strat_ret = report['return']
    ann_ret = (1+strat_ret.mean())**252 - 1
    sharpe = strat_ret.mean() / max(strat_ret.std(), 1e-10) * np.sqrt(252)
    cum = (1+strat_ret).cumprod()
    max_dd = (cum/cum.cummax()-1).min()
    
    print(f"  Sharpe: {sharpe:.3f}  Return: {ann_ret:+.2%}  MaxDD: {max_dd:.2%}")
    
    return dict(name=name, n_feat=n_feat, sharpe=sharpe, ann_ret=ann_ret, max_dd=max_dd)


if __name__ == '__main__':
    r1 = run(Alpha158, 'Alpha158 Baseline')
    r2 = run(MyHandler, 'Alpha158 + Custom')
    
    print(f"\nComparison:")
    print(f"  Baseline Sharpe: {r1['sharpe']:.3f} → Custom: {r2['sharpe']:.3f}")
    if r2['sharpe'] > r1['sharpe']:
        print(f"  ✅ Improvement: +{(r2['sharpe']-r1['sharpe'])/abs(r1['sharpe'])*100:.1f}%")
    else:
        print(f"  ❌ Degraded")
