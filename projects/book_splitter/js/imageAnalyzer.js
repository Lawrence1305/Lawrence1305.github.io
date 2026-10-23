class ImageAnalyzer {
    async analyze(file, debugCallback) {
        const log = (msg, data, type) => {
            if (debugCallback) debugCallback(msg, data, type);
        };

        const img = await BookSplitterUtils.loadImage(file);
        const analysisSurface = BookSplitterUtils.createAnalysisSurface(img);
        const { width, height, data } = analysisSurface;

        const analysis = { rows: [], stats: { minBrightness: 255, maxBrightness: 0, avgBrightness: 0 } };
        const sampleRate = Math.min(10, Math.max(1, Math.floor(height / 10000)));

        let totalBrightness = 0, sampleCount = 0;

        for (let y = 0; y < height; y += sampleRate) {
            let rSum = 0, gSum = 0, bSum = 0, brightnessSum = 0;

            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                rSum += data[i];
                gSum += data[i + 1];
                bSum += data[i + 2];
                brightnessSum += (data[i] + data[i + 1] + data[i + 2]) / 3;
            }

            const avgBrightness = brightnessSum / width;
            analysis.rows.push({ y, brightness: avgBrightness });
            analysis.stats.minBrightness = Math.min(analysis.stats.minBrightness, avgBrightness);
            analysis.stats.maxBrightness = Math.max(analysis.stats.maxBrightness, avgBrightness);
            totalBrightness += avgBrightness;
            sampleCount++;
        }

        analysis.stats.avgBrightness = totalBrightness / sampleCount;

        analysisSurface.canvas.width = 0;
        analysisSurface.canvas.height = 0;
        log('分析完成', null, 'success');
        return analysis;
    }
}
