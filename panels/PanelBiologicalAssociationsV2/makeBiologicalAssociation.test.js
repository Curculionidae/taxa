import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeBiologicalAssociation, publishedTaxonName } from './makeBiologicalAssociation.js'

// Real API shapes captured from /biological_associations?extend[]=object,subject
// on sfg.taxonworks.org (project 40). A CO/FO subject/object serialises its
// determination in a plain `otu_tag` span (no authorship) and its object_label
// is a catalog string, so the label cell must come from the specimen's DWC
// scientificName instead.

const FO_SUBJECT = {
  base_class: 'FieldOccurrence',
  id: 5000,
  object_tag:
    '<span class="feedback feedback-thin feedback-info">1</span>&nbsp;<span class="feedback feedback-thin">det. <span class="otu_tag"><i>Hypera</i> (<i>Kippenbergia</i>) <i>arator</i>&nbsp;<b>Hypera arator</b></span> by Jilg on 2022-7-24</span>',
  object_label:
    'FieldOccurrence 5000; 7034fcb2-1bdb-4c02-93fd-f3e54b8c4733; Germany: Brandenburg\n16248 Oderberg, Germany, 2022/07/24\nJakob Jilg'
}

const OTU_OBJECT = {
  base_class: 'Otu',
  id: 1383723,
  object_tag: '<span class="otu_tag"><i>Dianthus carthusianorum</i> L.</span>',
  object_label: 'Dianthus carthusianorum L.'
}

const baseData = {
  id: 253118,
  subject: FO_SUBJECT,
  object: OTU_OBJECT,
  biological_relationship: { name: 'collected from' }
}

const basic = { subject_otu_id: 1411454, object_otu_id: 1383723 }

test('CO/FO label uses the DWC scientificName (italic name + roman authorship), not the catalog string', () => {
  const locality = new Map([
    ['FieldOccurrence:5000', { scientificName: 'Hypera (Kippenbergia) arator (Linnaeus, 1758)' }]
  ])

  const ba = makeBiologicalAssociation(baseData, [], [], [], basic, locality)

  assert.equal(ba.subjectAnatomicalPart, null)
  assert.equal(
    ba.subjectSpeciesHtml,
    '<i>Hypera (Kippenbergia) arator</i> (Linnaeus, 1758)'
  )
  // OTU link + specimen modal wiring preserved
  assert.equal(ba.subjectOtuId, 1411454)
  assert.equal(ba.subjectSpecimenType, 'FieldOccurrence')
  assert.equal(ba.subjectSpecimenId, 5000)
  // no leak of the raw "FieldOccurrence 5000; <uuid>; …" string
  assert.ok(!ba.subjectSpeciesHtml.includes('FieldOccurrence 5000'))
})

test('an AnatomicalPart wrapping a CO/FO keeps its part name apart and links the DWC name', () => {
  const data = {
    ...baseData,
    subject: {
      base_class: 'AnatomicalPart',
      id: 99,
      object_tag: '<span>nidus: <span class="otu_tag"><i>Hypera arator</i></span></span>',
      object_label: 'nidus: FieldOccurrence 4996; 1234abcd; Germany'
    }
  }
  const locality = new Map([
    ['FieldOccurrence:4996', { scientificName: 'Hypera (Kippenbergia) arator (Linnaeus, 1758)' }]
  ])

  const ba = makeBiologicalAssociation(data, [], [], [], basic, locality)

  assert.equal(ba.subjectAnatomicalPart, 'nidus')
  assert.equal(
    ba.subjectSpeciesHtml,
    '<i>Hypera (Kippenbergia) arator</i> (Linnaeus, 1758)'
  )
  assert.equal(ba.subjectSpecimenType, 'FieldOccurrence')
  assert.equal(ba.subjectSpecimenId, 4996)
})

test('OTU entities are unchanged (no specimen name in play)', () => {
  const ba = makeBiologicalAssociation(baseData, [], [], [], basic, new Map())

  // object is the Dianthus OTU: the name comes from its otu_tag span, with
  // TaxonWorks' own italics
  assert.equal(ba.objectAnatomicalPart, null)
  assert.equal(ba.objectSpeciesHtml, '<i>Dianthus carthusianorum</i> L.')
  assert.equal(ba.objectOtuId, 1383723)
  assert.equal(ba.objectSpecimenType, null)
})

test('AnatomicalPart of a taxon (no wrapped specimen) splits into a part term + name', () => {
  const data = {
    ...baseData,
    subject: {
      base_class: 'AnatomicalPart',
      id: 42,
      object_tag:
        '<span>larvae: <span class="otu_tag"><i>Hypera</i> (<i>Kippenbergia</i>) <i>arator</i> (Linnaeus, 1758)</span></span>',
      object_label: 'larvae: Hypera (Kippenbergia) arator (Linnaeus, 1758)'
    }
  }

  const ba = makeBiologicalAssociation(data, [], [], [], basic, new Map())

  // resolveSpecimenRef finds no CollectionObject/FieldOccurrence token, so
  // there is no specimen name and no ⓘ button; the part name is still pulled
  // off as the part term and the ": " head dropped from the body (same shape the
  // specimen-wrapping and name-span AnatomicalPart cases already produce).
  assert.equal(ba.subjectSpecimenType, null)
  assert.equal(ba.subjectAnatomicalPart, 'larvae')
  assert.equal(
    ba.subjectSpeciesHtml,
    '<i>Hypera</i> (<i>Kippenbergia</i>) <i>arator</i> (Linnaeus, 1758)'
  )
})

test('CO/FO with no DWC record shows the determination from its tag', () => {
  const ba = makeBiologicalAssociation(baseData, [], [], [], basic, new Map())

  // The determination OTU has a name of its own ("Hypera arator" in bold) that
  // only repeats its taxon name, so the taxon name is shown.
  assert.equal(ba.subjectAnatomicalPart, null)
  assert.equal(ba.subjectSpeciesHtml, '<i>Hypera</i> (<i>Kippenbergia</i>) <i>arator</i>')
})

test('a CollectionObject and a FieldOccurrence sharing a numeric id do not collide', () => {
  // Two associations on the same page: one whose subject is CollectionObject
  // 5000, one whose subject is FieldOccurrence 5000. Keyed by id alone the
  // second would overwrite the first; keyed by type+id they stay separate.
  const locality = new Map([
    ['CollectionObject:5000', { scientificName: 'Larinus latus (Herbst, 1783)', recordedBy: 'Smith' }],
    ['FieldOccurrence:5000', { scientificName: 'Hypera arator (Linnaeus, 1758)', recordedBy: 'Jilg' }]
  ])

  const coRow = { ...baseData, subject: { ...FO_SUBJECT, base_class: 'CollectionObject', id: 5000 } }
  const foRow = { ...baseData, subject: { ...FO_SUBJECT, base_class: 'FieldOccurrence', id: 5000 } }

  const co = makeBiologicalAssociation(coRow, [], [], [], basic, locality)
  const fo = makeBiologicalAssociation(foRow, [], [], [], basic, locality)

  assert.equal(co.subjectSpeciesHtml, '<i>Larinus latus</i> (Herbst, 1783)')
  assert.equal(co.subjectCollector, 'Smith')
  assert.equal(fo.subjectSpeciesHtml, '<i>Hypera arator</i> (Linnaeus, 1758)')
  assert.equal(fo.subjectCollector, 'Jilg')
})

test('AnatomicalPart fallback (no DWC, no name span) keeps the part name apart and drops the catalog head', () => {
  const data = {
    ...baseData,
    subject: {
      base_class: 'AnatomicalPart',
      id: 99,
      object_tag: '<span>nidus: FieldOccurrence 4996</span>',
      object_label: 'nidus: FieldOccurrence 4996; 1234abcd-0000; Germany'
    }
  }

  const ba = makeBiologicalAssociation(data, [], [], [], basic, new Map())

  assert.equal(ba.subjectAnatomicalPart, 'nidus')
  assert.equal(ba.subjectSpeciesHtml, 'FieldOccurrence 4996; 1234abcd-0000; Germany')
  assert.ok(!ba.subjectSpeciesHtml.startsWith('nidus:'))
})

const CAREX_SP = {
  base_class: 'Otu',
  id: 735260,
  object_tag: '<span class="otu_tag"><i>Carex</i>&nbsp;<b>Carex sp.</b></span>',
  object_label: 'Carex L. Carex sp.'
}

test('an OTU with a taxon name and a name of its own shows its own name alone', () => {
  const ba = makeBiologicalAssociation({ ...baseData, object: CAREX_SP }, [], [], [], basic, new Map())
  assert.equal(ba.objectSpeciesHtml, 'Carex sp.')
})

test('an OTU with a name of its own and no taxon name shows that name', () => {
  const object = {
    base_class: 'Otu',
    id: 735204,
    object_tag: '<span class="otu_tag"><b>Cycas sp.</b></span>',
    object_label: 'Cycas sp.'
  }
  const ba = makeBiologicalAssociation({ ...baseData, object }, [], [], [], basic, new Map())
  assert.equal(ba.objectSpeciesHtml, 'Cycas sp.')
})

test('a synonym OTU with a name of its own shows that name, once', () => {
  const object = {
    base_class: 'Otu',
    id: 1,
    object_tag: '<span class="otu_tag"><i>Knautia sylvatica</i> (L.) Duby&nbsp;<b>Knautia silvatica</b> <em>now</em> <i>Knautia drymeja</i> Heuff.&nbsp;<b>Knautia silvatica</b></span>',
    object_label: 'Knautia sylvatica (L.) Duby Knautia silvatica'
  }
  const ba = makeBiologicalAssociation({ ...baseData, object }, [], [], [], basic, new Map())
  assert.equal(ba.objectSpeciesHtml, 'Knautia silvatica')
})

test('an OTU whose own name repeats its taxon name shows the taxon name', () => {
  const object = {
    base_class: 'Otu',
    id: 2,
    object_tag: '<span class="otu_tag"><i>Isatis tinctoria</i>&nbsp;<b>Isatis tinctoria</b></span>',
    object_label: 'Isatis tinctoria L. Isatis tinctoria'
  }
  const ba = makeBiologicalAssociation({ ...baseData, object }, [], [], [], basic, new Map())
  assert.equal(ba.objectSpeciesHtml, '<i>Isatis tinctoria</i>')
})

test('a genus OTU keeps its author, only a specimen determined to genus reads "sp."', () => {
  const genusTag = '<span class="otu_tag"><i>Carex</i> L.</span>'
  const object = { base_class: 'Otu', id: 1408614, object_tag: genusTag, object_label: 'Carex L.' }
  const asOtu = makeBiologicalAssociation({ ...baseData, object }, [], [], [], basic, new Map())
  assert.equal(asOtu.objectSpeciesHtml, '<i>Carex</i> L.')

  const specimen = {
    base_class: 'CollectionObject',
    id: 7,
    object_tag: `det. ${genusTag} on 2011`,
    object_label: 'CollectionObject 7; abc'
  }
  const asSpecimen = makeBiologicalAssociation({ ...baseData, object: specimen }, [], [], [], basic, new Map())
  assert.equal(asSpecimen.objectSpeciesHtml, '<i>Carex</i> sp.')

  // An AnatomicalPart wrapping a specimen is a specimen determination too,
  // one of a taxon ("leaf: Carex L.") is about the genus.
  const part = { base_class: 'AnatomicalPart', id: 9, object_tag: `<span>nidus: ${genusTag}</span>` }
  const ofSpecimen = makeBiologicalAssociation(
    { ...baseData, object: { ...part, object_label: 'nidus: CollectionObject 7; abc' } },
    [], [], [], basic, new Map())
  assert.equal(ofSpecimen.objectSpeciesHtml, '<i>Carex</i> sp.')
  const ofTaxon = makeBiologicalAssociation(
    { ...baseData, object: { ...part, object_label: 'leaf: Carex L.' } },
    [], [], [], basic, new Map())
  assert.equal(ofTaxon.objectSpeciesHtml, '<i>Carex</i> L.')
})

test('an OTU participant takes name and link from its resolved OTU link', () => {
  const row = { ...basic, object_otu_id: 735260 }
  const data = { ...baseData, object: CAREX_SP }
  const links = new Map([['735260', { ownName: 'Carex sp.', otuId: 1408614 }]])
  const linked = makeBiologicalAssociation(data, [], [], [], row, new Map(), new Map(), links)
  assert.equal(linked.objectOtuId, 1408614)
  assert.equal(linked.objectSpeciesHtml, 'Carex sp.')
  assert.equal(makeBiologicalAssociation(data, [], [], [], row, new Map()).objectOtuId, 735260)
})

test('the OTU record overrules the tag on whether the own name is shown', () => {
  // The record says the own name only repeats the taxon name: taxon name it is.
  const data = { ...baseData, object: CAREX_SP }
  const links = new Map([['735260', { ownName: null, otuId: 735260 }]])
  const ba = makeBiologicalAssociation(data, [], [], [], basic, new Map(), new Map(), links)
  assert.equal(ba.objectSpeciesHtml, '<i>Carex</i>')
})

test('a specimen keeps the link to the OTU it is filed under', () => {
  // Even if the link map knew an OTU with the specimen's id, or its
  // determination OTU, a specimen row is not redirected.
  const links = new Map([['1411454', { ownName: null, otuId: 999 }], ['5000', { ownName: null, otuId: 999 }]])
  const ba = makeBiologicalAssociation(baseData, [], [], [], basic, new Map(), new Map(), links)
  assert.equal(ba.subjectOtuId, 1411454)
})

// Dorycnium suffruticosum Vill. (TN 1630373) is filed, as TaxonWorks wants a
// synonym, under Lotus, the genus of its valid name; `cached` therefore reads
// "Lotus suffruticosus". OTU 736069 carries the published name as its own.
// Shapes from /otus?otu_id[]=736069&extend[]=taxon_name and the association's
// object_tag (2026-10-28).
const LOTUS_DORYCNIUM = {
  id: 1630374, nomenclatural_code: 'icn', cached: 'Lotus dorycnium', cached_html: '<i>Lotus dorycnium</i>',
  cached_author_year: 'L.', cached_valid_taxon_name_id: 1630374
}
const DORYCNIUM_SUFFRUTICOSUM = {
  id: 1630373, type: 'Protonym', nomenclatural_code: 'icn', cached: 'Lotus suffruticosus',
  cached_html: '<i>Lotus suffruticosus</i>', cached_author_year: 'Vill.',
  cached_original_combination: 'Dorycnium suffruticosum',
  cached_original_combination_html: '<i>Dorycnium suffruticosum</i>', cached_valid_taxon_name_id: 1630374
}
const DORYCNIUM_OTU = {
  id: 736069, name: 'Dorycnium suffruticosum', taxon_name_id: 1630373, taxon_name: DORYCNIUM_SUFFRUTICOSUM,
  accepted_otu_id: 1447207, accepted_taxon_name: LOTUS_DORYCNIUM
}
const DORYCNIUM_OBJECT = {
  base_class: 'Otu',
  id: 736069,
  object_tag: '<span class="otu_tag"><i>Lotus suffruticosus</i> Vill.&nbsp;<b>Dorycnium suffruticosum</b> <em>now</em> <i>Lotus dorycnium</i> L.&nbsp;<b>Dorycnium suffruticosum</b></span>',
  object_label: 'Lotus suffruticosus Vill. Dorycnium suffruticosum now Lotus dorycnium L. Dorycnium suffruticosum'
}

test('a plant synonym from another genus reads as published, with its author', () => {
  const row = { ...basic, object_otu_id: 736069 }
  const otus = new Map([['736069', DORYCNIUM_OTU]])
  const data = { ...baseData, object: DORYCNIUM_OBJECT }
  // The own name only repeats the published name, from the tag and from the OTU record
  for (const links of [new Map(), new Map([['736069', { ownName: 'Dorycnium suffruticosum', otuId: 736069 }]])]) {
    const ba = makeBiologicalAssociation(data, [], [], [], row, new Map(), otus, links)
    assert.equal(ba.objectSpeciesHtml, '<i>Dorycnium suffruticosum</i> Vill.')
    assert.equal(ba.objectAcceptedNameHtml, '<i>Lotus dorycnium</i> L.')
  }
  // Without its own name, the OTU would otherwise show "Lotus suffruticosus Vill."
  const plainTag = { ...DORYCNIUM_OBJECT, object_tag: '<span class="otu_tag"><i>Lotus suffruticosus</i> Vill. <em>now</em> <i>Lotus dorycnium</i> L.</span>' }
  const plain = makeBiologicalAssociation({ ...baseData, object: plainTag }, [], [], [], row, new Map(),
    new Map([['736069', { ...DORYCNIUM_OTU, name: null }]]))
  assert.equal(plain.objectSpeciesHtml, '<i>Dorycnium suffruticosum</i> Vill.')
})

test('an own name other than the published one still stands', () => {
  const row = { ...basic, object_otu_id: 736069 }
  const otus = new Map([['736069', { ...DORYCNIUM_OTU, name: 'Dorycnium sp.' }]])
  const links = new Map([['736069', { ownName: 'Dorycnium sp.', otuId: 736069 }]])
  const ba = makeBiologicalAssociation({ ...baseData, object: DORYCNIUM_OBJECT }, [], [], [], row, new Map(), otus, links)
  assert.equal(ba.objectSpeciesHtml, 'Dorycnium sp.')
})

test('only an ICN synonym with an original combination reads as published', () => {
  assert.equal(publishedTaxonName(DORYCNIUM_SUFFRUTICOSUM).cached, 'Dorycnium suffruticosum')
  // a valid name's original combination is its basionym (Lychnis alba)
  const silene = { id: 1585386, nomenclatural_code: 'icn', cached: 'Silene latifolia subsp. alba',
    cached_author_year: '(Mill.) Greuter & Burdet', cached_original_combination: 'Lychnis alba', cached_valid_taxon_name_id: 1585386 }
  assert.equal(publishedTaxonName(silene), silene)
  // an ICZN synonym marks the transfer with parentheses around the author
  const weevil = { ...DORYCNIUM_SUFFRUTICOSUM, nomenclatural_code: 'iczn' }
  assert.equal(publishedTaxonName(weevil), weevil)
  // without an original combination there is nothing else to show
  const lens = { ...DORYCNIUM_SUFFRUTICOSUM, cached_original_combination: null, cached_original_combination_html: null }
  assert.equal(publishedTaxonName(lens), lens)
})

// ---- A specimen's name comes from its OTU record, not a lagging DwC index ----
// Case from Hypera (ts, 2026-12-05): FOs of Brachypera (Antidonus) lunata whose
// DwC record still read "Hypera lunata Wollaston, 1854", shown without "now"
// while the Genus filter (OTU record) placed them in Brachypera.
const LUNATA = {
  id: 1500, name: null, taxon_name_id: 150,
  taxon_name: { id: 150, cached: 'Brachypera (Antidonus) lunata',
    cached_html: '<i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i>', cached_author_year: '(Wollaston, 1854)',
    cached_valid_taxon_name_id: 150, rank_string: 'NomenclaturalRank::Iczn::SpeciesGroup::Species' }
}
const lunataFo = { base_class: 'FieldOccurrence', id: 6100,
  object_tag: 'det. <span class="otu_tag"><i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i></span> by X',
  object_label: 'FieldOccurrence 6100; abc; Greece' }
const lunataPart = { base_class: 'AnatomicalPart', id: 6101,
  object_tag: '<span>larvae: <span class="otu_tag"><i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i></span></span>',
  object_label: 'larvae: FieldOccurrence 6100; abc; Greece' }
const staleDwc = new Map([['FieldOccurrence:6100', { scientificName: 'Hypera lunata Wollaston, 1854' }]])
const lunataBasic = { subject_otu_id: 1500, object_otu_id: 1383723 }
const withOtus = (...otus) => new Map(otus.map(otu => [String(otu.id), otu]))

test('a specimen of a valid OTU shows the OTU\'s current name, not a stale DwC name', () => {
  for (const subject of [lunataFo, lunataPart]) {
    const ba = makeBiologicalAssociation({ ...baseData, subject }, [], [], [], lunataBasic, staleDwc, withOtus(LUNATA))
    assert.equal(ba.subjectSpeciesHtml, '<i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i> (Wollaston, 1854)')
    assert.equal(ba.subjectAcceptedNameHtml, null, 'not a synonym: no "now"')
    assert.equal(ba.subjectSpecimenType, 'FieldOccurrence')
    assert.equal(ba.subjectLocality.scientificName, 'Hypera lunata Wollaston, 1854', 'DwC still supplies the details')
  }
  const part = makeBiologicalAssociation({ ...baseData, subject: lunataPart }, [], [], [], lunataBasic, staleDwc, withOtus(LUNATA))
  assert.equal(part.subjectAnatomicalPart, 'larvae')
})

test('a specimen of a synonym OTU still reads "recorded now current"', () => {
  const synonym = { id: 1501, name: null, taxon_name_id: 151,
    taxon_name: { id: 151, cached: 'Hypera lunata', cached_html: '<i>Hypera lunata</i>', cached_author_year: 'Wollaston, 1854',
      cached_valid_taxon_name_id: 150 },
    accepted_taxon_name: LUNATA.taxon_name, accepted_otu_id: 1500 }
  const fo = { ...lunataFo, object_tag: 'det. <span class="otu_tag"><i>Hypera lunata</i></span> by X' }
  const ba = makeBiologicalAssociation({ ...baseData, subject: fo }, [], [], [], { ...lunataBasic, subject_otu_id: 1501 },
    staleDwc, withOtus(synonym))
  assert.equal(ba.subjectSpeciesHtml, '<i>Hypera lunata</i>')
  assert.equal(ba.subjectAcceptedNameHtml, '<i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i> (Wollaston, 1854)')
})

test('a specimen determined to genus reads "sp." from its OTU too', () => {
  const genus = { id: 1502, name: null, taxon_name_id: 152,
    taxon_name: { id: 152, cached: 'Erodium', cached_html: '<i>Erodium</i>', cached_author_year: "L'Hér.",
      cached_valid_taxon_name_id: 152, rank_string: 'NomenclaturalRank::Icn::GenusGroup::Genus' } }
  const co = { base_class: 'CollectionObject', id: 7, object_tag: 'det. <span class="otu_tag"><i>Erodium</i></span>',
    object_label: 'CollectionObject 7; abc' }
  const dwc = new Map([['CollectionObject:7', { scientificName: "Erodium L'Hér." }]])
  const ba = makeBiologicalAssociation({ ...baseData, object: co }, [], [], [], { ...basic, object_otu_id: 1502 }, dwc, withOtus(genus))
  assert.equal(ba.objectSpeciesHtml, '<i>Erodium</i> sp.')
})

test('without a TaxonName, or with a name of its own, the DwC name still stands', () => {
  const unnamed = { id: 1503, name: 'morphospecies 4', taxon_name_id: null, taxon_name: null }
  const ownName = { ...LUNATA, id: 1504, name: 'Hypera lunata (Aegean form)' }
  for (const otu of [unnamed, ownName]) {
    const ba = makeBiologicalAssociation({ ...baseData, subject: lunataFo }, [], [], [],
      { ...lunataBasic, subject_otu_id: otu.id }, staleDwc, withOtus(otu))
    assert.equal(ba.subjectSpeciesHtml, '<i>Hypera lunata</i> Wollaston, 1854')
  }
  // An own name that only repeats the taxon name is no own name
  const repeat = { ...LUNATA, id: 1505, name: 'Brachypera (Antidonus) lunata' }
  const ba = makeBiologicalAssociation({ ...baseData, subject: lunataFo }, [], [], [],
    { ...lunataBasic, subject_otu_id: 1505 }, staleDwc, withOtus(repeat))
  assert.equal(ba.subjectSpeciesHtml, '<i>Brachypera</i> (<i>Antidonus</i>) <i>lunata</i> (Wollaston, 1854)')
})
