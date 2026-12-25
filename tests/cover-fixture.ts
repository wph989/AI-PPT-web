import { expect } from '@playwright/test'
import { publicValidator } from '@aippt/protocol/validate'
import type { DocumentModel } from '@aippt/protocol/types'
import { draftFixture } from './page-draft-fixture'

export function buildCoverModel(
  deckId: string,
  idx: number,
  bgHex: string,
  accentHex: string,
  headline: string,
  subtitle: string
): DocumentModel {
  const { workspace } = draftFixture()
  const base = structuredClone(workspace.documentModel)
  const uid = (n: number) => `00000000-0000-4000-8000-${String(idx * 100 + n).padStart(12, '0')}`
  const slideId = uid(1)
  const barId = uid(2)
  const cardId = uid(3)
  const titleId = uid(4)
  const subId = uid(5)
  const isDark = bgHex.startsWith('#0') || bgHex.startsWith('#1')

  base.deckId = deckId
  base.slideOrder = [slideId]
  base.pages = [
    {
      slideId,
      slideRevision: 1,
      layoutRef: null,
      background: {
        kind: 'solid',
        color: { kind: 'srgb', value: bgHex, alpha: 1 },
      },
      notes: '',
      sourceBindings: [],
      elementOrder: [cardId, barId, titleId, subId],
      elements: [
        {
          kind: 'shape',
          elementId: cardId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 36,
            y: 36,
            width: 648,
            height: 333,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {
            fill: {
              kind: 'solid',
              color: {
                kind: 'srgb',
                value: isDark ? '#1e293b' : '#ffffff',
                alpha: isDark ? 0.6 : 0.92,
              },
            },
            line: null,
            opacity: 1,
            shadow: null,
          },
          protection: {
            content: false,
            style: false,
            geometry: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, style: false, geometry: false, layout: false },
          originRef: null,
          sourceBindings: [],
          content: {
            geometrySource: { kind: 'preset', name: 'rect', adjustments: [] },
            text: null,
          },
        },
        {
          kind: 'shape',
          elementId: barId,
          elementRevision: 1,
          parentId: null,
          geometry: { x: 64, y: 74, width: 76, height: 8, rotation: 0, flipX: false, flipY: false },
          style: {
            fill: { kind: 'solid', color: { kind: 'srgb', value: accentHex, alpha: 1 } },
            line: null,
            opacity: 1,
            shadow: null,
          },
          protection: {
            content: false,
            style: false,
            geometry: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, style: false, geometry: false, layout: false },
          originRef: null,
          sourceBindings: [],
          content: {
            geometrySource: { kind: 'preset', name: 'rect', adjustments: [] },
            text: null,
          },
        },
        {
          kind: 'text',
          elementId: titleId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 64,
            y: 108,
            width: 580,
            height: 110,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {},
          originRef: null,
          sourceBindings: [],
          protection: {
            content: false,
            geometry: false,
            style: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, geometry: false, style: false, layout: false },
          content: {
            paragraphs: [
              {
                paragraphId: uid(11),
                paragraphStyle: { lineSpacing: { kind: 'multiple', value: 1.25 } },
                runs: [
                  {
                    kind: 'text',
                    runId: uid(12),
                    text: headline,
                    runStyle: {
                      fontSize: 30,
                      bold: true,
                      color: {
                        kind: 'srgb',
                        value: isDark ? '#f8fafc' : '#0f172a',
                        alpha: 1,
                      },
                    },
                  },
                ],
              },
            ],
            textFrame: {
              direction: 'horizontal',
              overflow: 'error',
              verticalAlign: 'top',
              margins: { left: 0, right: 0, top: 0, bottom: 0 },
            },
          },
        },
        {
          kind: 'text',
          elementId: subId,
          elementRevision: 1,
          parentId: null,
          geometry: {
            x: 64,
            y: 236,
            width: 560,
            height: 80,
            rotation: 0,
            flipX: false,
            flipY: false,
          },
          style: {},
          originRef: null,
          sourceBindings: [],
          protection: {
            content: false,
            geometry: false,
            style: false,
            structure: false,
            brandPolicyRef: null,
            revision: 1,
          },
          overrides: { content: false, geometry: false, style: false, layout: false },
          content: {
            paragraphs: [
              {
                paragraphId: uid(21),
                paragraphStyle: { lineSpacing: { kind: 'multiple', value: 1.45 } },
                runs: [
                  {
                    kind: 'text',
                    runId: uid(22),
                    text: subtitle,
                    runStyle: {
                      fontSize: 15,
                      color: {
                        kind: 'srgb',
                        value: isDark ? '#94a3b8' : '#475569',
                        alpha: 1,
                      },
                    },
                  },
                ],
              },
            ],
            textFrame: {
              direction: 'horizontal',
              overflow: 'error',
              verticalAlign: 'top',
              margins: { left: 0, right: 0, top: 0, bottom: 0 },
            },
          },
        },
      ],
    },
  ]
  expect(publicValidator.check('DocumentModel', base)).toEqual([])
  return base
}
