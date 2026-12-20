/* Server-owned shipment state machine (PRD §8). */
(function (root) {
  'use strict';
  var UC = (root.UC = root.UC || {});

  var transitions = {
    SCHEDULED: ['MATCHING', 'CANCELLED'],
    MATCHING: ['ASSIGNED', 'NEEDS_OPERATOR', 'CANCELLED'],
    NEEDS_OPERATOR: ['MATCHING', 'CANCELLED'],
    ASSIGNED: ['EN_ROUTE_PICKUP', 'MATCHING', 'CANCELLED'],
    EN_ROUTE_PICKUP: ['ARRIVED_PICKUP', 'MATCHING', 'CANCELLED'],
    ARRIVED_PICKUP: ['PICKED_UP', 'MATCHING', 'CANCELLED'],
    PICKED_UP: ['IN_TRANSIT', 'FAILED'],
    IN_TRANSIT: ['ARRIVED_DROPOFF', 'FAILED'],
    ARRIVED_DROPOFF: ['DELIVERED', 'FAILED'],
    DELIVERED: [], CANCELLED: [], FAILED: []
  };

  var labels = {
    SCHEDULED: 'Scheduled', MATCHING: 'Finding an operator', NEEDS_OPERATOR: 'Needs operator',
    ASSIGNED: 'Operator assigned', EN_ROUTE_PICKUP: 'Heading to pickup', ARRIVED_PICKUP: 'At pickup',
    PICKED_UP: 'Picked up', IN_TRANSIT: 'In transit', ARRIVED_DROPOFF: 'At drop-off',
    DELIVERED: 'Delivered', CANCELLED: 'Cancelled', FAILED: 'Failed'
  };

  var tone = {
    SCHEDULED: 'neutral', MATCHING: 'info', NEEDS_OPERATOR: 'warning', ASSIGNED: 'info', EN_ROUTE_PICKUP: 'info',
    ARRIVED_PICKUP: 'info', PICKED_UP: 'info', IN_TRANSIT: 'info', ARRIVED_DROPOFF: 'info',
    DELIVERED: 'positive', CANCELLED: 'neutral', FAILED: 'negative'
  };

  // Operator command → [required current state, next state]
  var operatorCommands = {
    START_PICKUP: ['ASSIGNED', 'EN_ROUTE_PICKUP'],
    ARRIVE_PICKUP: ['EN_ROUTE_PICKUP', 'ARRIVED_PICKUP'],
    CONFIRM_PICKUP: ['ARRIVED_PICKUP', 'PICKED_UP'],
    START_TRANSIT: ['PICKED_UP', 'IN_TRANSIT'],
    ARRIVE_DROPOFF: ['IN_TRANSIT', 'ARRIVED_DROPOFF'],
    COMPLETE_DELIVERY: ['ARRIVED_DROPOFF', 'DELIVERED']
  };

  var PRE_PICKUP = ['SCHEDULED', 'MATCHING', 'NEEDS_OPERATOR', 'ASSIGNED', 'EN_ROUTE_PICKUP', 'ARRIVED_PICKUP'];
  var IN_POSSESSION = ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED_DROPOFF'];
  var OPERATOR_ACTIVE = ['ASSIGNED', 'EN_ROUTE_PICKUP', 'ARRIVED_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED_DROPOFF'];
  var TERMINAL = ['DELIVERED', 'CANCELLED', 'FAILED'];

  function canTransition(from, to) { return (transitions[from] || []).indexOf(to) >= 0; }

  UC.lifecycle = {
    transitions: transitions, labels: labels, tone: tone, operatorCommands: operatorCommands,
    PRE_PICKUP: PRE_PICKUP, IN_POSSESSION: IN_POSSESSION, OPERATOR_ACTIVE: OPERATOR_ACTIVE, TERMINAL: TERMINAL,
    canTransition: canTransition,
    isTerminal: function (s) { return TERMINAL.indexOf(s) >= 0; },
    isPrePickup: function (s) { return PRE_PICKUP.indexOf(s) >= 0; },
    isActive: function (s) { return TERMINAL.indexOf(s) < 0; },
    label: function (s) { return labels[s] || s; }
  };
  if (typeof module === 'object' && module.exports) module.exports = UC.lifecycle;
})(typeof globalThis !== 'undefined' ? globalThis : this);
