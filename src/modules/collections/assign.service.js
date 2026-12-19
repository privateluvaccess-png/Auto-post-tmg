'use strict';
const cci = require('../../repositories/collectionImages.repository');

/** Manual assignment helpers. Each returns how many images were newly added to the target. */
const assignRange = (target, from, to) => cci.assign({ collectionId: target.id, mode: 'range', from, to });
const assignUnassigned = (target) => cci.assign({ collectionId: target.id, mode: 'unassigned' });
const copyCollection = (source, target) => cci.assign({ collectionId: target.id, mode: 'collection', sourceId: source.id });

module.exports = { assignRange, assignUnassigned, copyCollection };
