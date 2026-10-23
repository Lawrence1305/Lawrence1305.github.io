class GraySeparatorDetectorV3 extends GraySeparatorDetector {
    detect(img, expectedPages = 0, options = {}) {
        let analysis = null;

        try {
            analysis = BookSplitterUtils.createAnalysisSurface(img);
            const config = this.buildConfig(
                img,
                analysis,
                options,
                expectedPages
            );
            const rows = this.analyzeRows(
                analysis.data,
                analysis.width,
                analysis.height
            );
            const configs = this.buildCandidateConfigs(
                config,
                analysis.scaleY
            );
            const validCandidates = configs.flatMap(
                (candidateConfig) => {
                    const boundaries = this.detectRegionChanges(
                        rows,
                        candidateConfig
                    );
                    const rawCandidates =
                        this.findSeparatorCandidates(
                            boundaries,
                            rows,
                            analysis.data,
                            analysis.width,
                            candidateConfig
                        );
                    return this.validateGraySeparators(
                        rawCandidates,
                        analysis.data,
                        analysis.width,
                        candidateConfig
                    );
                }
            );
            const refined = validCandidates.map((candidate) =>
                this.refineCandidate(candidate, rows, config)
            );
            const minGap = Math.max(
                6,
                Math.round(analysis.height * 0.005)
            );
            const candidates = BookSplitterV3Core.dedupeCandidates(
                refined,
                minGap
            );
            const sequence = BookSplitterV3Core.selectPageSequence(
                candidates,
                analysis.height,
                expectedPages,
                {
                    minPageHeight: Math.floor(
                        analysis.height * 0.015
                    ),
                    maxPages: 50
                }
            );

            if (!sequence || sequence.pageCount < 2) {
                this.debug(
                    'V3 未形成可靠页面序列，回退到 V1',
                    null,
                    'warning'
                );
                return this.detectWithV1(
                    img,
                    expectedPages,
                    options
                );
            }

            this.debug(
                `V3 选中 ${sequence.pageCount} 页`,
                {
                    candidates: candidates.length,
                    quality: sequence.quality,
                    heightCoefficient: sequence.coefficient
                },
                'success'
            );

            return BookSplitterUtils.mapSplitPoints(
                sequence.boundaries,
                img.height,
                analysis.height
            );
        } catch (error) {
            this.debug(
                `V3 检测失败，回退到 V1: ${error.message}`,
                null,
                'warning'
            );
            return this.detectWithV1(img, expectedPages, options);
        } finally {
            if (analysis) {
                analysis.canvas.width = 0;
                analysis.canvas.height = 0;
            }
        }
    }

    buildConfig(img, analysis, options, expectedPages) {
        const sensitivity =
            options.sensitivity !== undefined
                ? options.sensitivity
                : 50;
        const isAutoMode = expectedPages === 0;
        const s = sensitivity / 10;
        const sf = sensitivity / 100;
        const scaleY = analysis.scaleY;

        return {
            windowSize: options.windowSize || 5,
            varianceChangeThreshold:
                options.varianceChangeThreshold ||
                0.5 - sf * 0.35,
            brightnessChangeThreshold:
                options.brightnessChangeThreshold ||
                15 - s * 1.2,
            edgeDensityChangeThreshold:
                options.edgeDensityChangeThreshold ||
                0.5 - sf * 0.35,
            grayBrightnessMin:
                options.grayBrightnessMin || 170 - s * 3,
            grayBrightnessMax:
                options.grayBrightnessMax || 230 + s * 3,
            grayColorDiffMax:
                Math.min(options.grayColorDiffMax || 15 + s * 4, 27),
            grayVarianceMax:
                options.grayVarianceMax || 10 + s * 3,
            minGrayRatio:
                options.minGrayRatio ||
                (isAutoMode ? 0.5 : 0.7 - sf * 0.3),
            minSeparatorHeight: Math.max(
                1,
                Math.round(
                    (options.minSeparatorHeight ||
                        (isAutoMode ? 2 : 3)) * scaleY
                )
            ),
            maxSeparatorHeight: Math.max(
                1,
                Math.round(
                    Math.min(
                        options.maxSeparatorHeight || 37.5,
                        37.5
                    ) * scaleY
                )
            ),
            minPageHeight: Math.max(
                1,
                Math.floor(
                    img.height *
                        (isAutoMode ? 0.02 : 0.015) *
                        scaleY
                )
            )
        };
    }

    buildCandidateConfigs(baseConfig, scaleY) {
        const makeConfig = (
            maxSourceHeight,
            colorDifference,
            minGrayRatio,
            varianceThreshold,
            brightnessThreshold,
            edgeThreshold,
            grayBrightnessMin,
            grayBrightnessMax,
            grayVarianceMax
        ) => ({
            ...baseConfig,
            maxSeparatorHeight: Math.max(
                1,
                Math.round(maxSourceHeight * scaleY)
            ),
            grayColorDiffMax: colorDifference,
            grayBrightnessMin,
            grayBrightnessMax,
            grayVarianceMax,
            minGrayRatio: Math.min(
                baseConfig.minGrayRatio,
                minGrayRatio
            ),
            varianceChangeThreshold: varianceThreshold,
            brightnessChangeThreshold: brightnessThreshold,
            edgeDensityChangeThreshold: edgeThreshold
        });

        return [
            makeConfig(
                37.5,
                27,
                0.55,
                baseConfig.varianceChangeThreshold,
                baseConfig.brightnessChangeThreshold,
                baseConfig.edgeDensityChangeThreshold,
                baseConfig.grayBrightnessMin,
                baseConfig.grayBrightnessMax,
                baseConfig.grayVarianceMax
            ),
            makeConfig(
                60,
                32,
                0.52,
                0.36,
                10,
                0.36,
                155,
                245,
                25
            ),
            makeConfig(
                100,
                36,
                0.5,
                0.3,
                8,
                0.3,
                150,
                250,
                30
            )
        ].filter(
            (config, index, configs) =>
                configs.findIndex(
                    (candidate) =>
                        candidate.maxSeparatorHeight ===
                            config.maxSeparatorHeight &&
                        candidate.grayColorDiffMax ===
                            config.grayColorDiffMax &&
                        candidate.minGrayRatio ===
                            config.minGrayRatio
                ) === index
        );
    }

    refineCandidate(candidate, rows, config) {
        const searchRange = Math.round(config.maxSeparatorHeight);
        const min = Math.max(0, candidate.start - searchRange);
        const max = Math.min(
            rows.length - 1,
            candidate.end + searchRange
        );
        let start = candidate.middle;
        let end = candidate.middle;

        while (
            start > min &&
            this.isSeparatorRow(rows[start - 1], config)
        ) {
            start--;
        }

        while (
            end < max &&
            this.isSeparatorRow(rows[end + 1], config)
        ) {
            end++;
        }

        const middle = Math.round((start + end) / 2);
        const thickness = end - start + 1;
        const thicknessScore = Math.min(
            10,
            (thickness / Math.max(config.minSeparatorHeight, 1)) * 2
        );

        return {
            ...candidate,
            start,
            end,
            middle,
            height: thickness,
            score: candidate.score + thicknessScore
        };
    }

    isSeparatorRow(row, config) {
        return (
            row.edgeDensity <= 0.03 &&
            row.totalVariance <= config.grayVarianceMax &&
            row.avgBrightness >= config.grayBrightnessMin &&
            row.avgBrightness <=
                Math.min(255, config.grayBrightnessMax + 15)
        );
    }

    detectWithV1(img, expectedPages, options) {
        return new GraySeparatorDetector().detect(
            img,
            expectedPages,
            options
        );
    }
}

if (typeof window !== 'undefined') {
    window.GraySeparatorDetectorV3 = GraySeparatorDetectorV3;
}
