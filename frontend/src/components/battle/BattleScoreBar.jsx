import React from 'react';

// Base44 ruleset: function expressions only, var only, no optional chaining/??.
var BattleScoreBar = function (props) {
  var challengerScore = props.challengerScore || 0;
  var opponentScore = props.opponentScore || 0;
  var total = challengerScore + opponentScore;
  var challengerPct = total > 0 ? Math.floor((challengerScore / total) * 100) : 50;
  var opponentPct = 100 - challengerPct;
  var challengerLeading = challengerScore > opponentScore;
  var opponentLeading = opponentScore > challengerScore;

  var containerStyle = {
    display: 'flex',
    width: '100%',
    minHeight: '44px',
    borderRadius: '6px',
    overflow: 'hidden',
    border: '2px solid #800020',
    fontFamily: '"Barlow Condensed", sans-serif',
  };

  var challengerStyle = {
    width: challengerPct + '%',
    backgroundColor: challengerLeading ? 'var(--gold)' : '#800020',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingLeft: '12px',
    color: challengerLeading ? 'var(--bg)' : 'var(--text)',
    fontWeight: 'bold',
    transition: 'width 0.4s ease',
  };

  var opponentStyle = {
    width: opponentPct + '%',
    backgroundColor: opponentLeading ? 'var(--gold)' : '#CC7755',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingRight: '12px',
    color: opponentLeading ? 'var(--bg)' : 'var(--text)',
    fontWeight: 'bold',
    transition: 'width 0.4s ease',
  };

  return (
    <div style={containerStyle}>
      <div style={challengerStyle}>{challengerScore}</div>
      <div style={opponentStyle}>{opponentScore}</div>
    </div>
  );
};

export default BattleScoreBar;
