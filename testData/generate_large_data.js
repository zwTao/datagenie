import fs from 'fs';
import path from 'path';

// 生成大数据集
const generateLargeDataset = () => {
    const fileName = path.join('large_dataset.csv');
    
    // 标题行已经写入，现在添加数据
    const stream = fs.createWriteStream(fileName, { flags: 'a' });
    
    const totalRows = 50000; // 5万行数据
    const genders = ['Male', 'Female'];
    const educations = ['High School', 'Bachelor', 'Master', 'PhD'];
    const industries = ['Technology', 'Finance', 'Healthcare', 'Education', 'Manufacturing'];
    const regions = ['North', 'South', 'East', 'West'];
    const loanStatuses = ['Approved', 'Denied'];
    
    let written = 0;
    
    const writeNext = () => {
        let canContinue = true;
        
        while (written < totalRows && canContinue) {
            const id = written + 1;
            const age = Math.floor(Math.random() * 50) + 20; // 20-70岁
            const gender = genders[Math.floor(Math.random() * genders.length)];
            const income = Math.floor(Math.random() * 150000) + 30000; // 3-18万
            const education = educations[Math.floor(Math.random() * educations.length)];
            const experience = Math.floor(Math.random() * 30) + 1; // 1-30年
            const industry = industries[Math.floor(Math.random() * industries.length)];
            const salary = Math.floor(Math.random() * 200000) + 50000; // 5-25万
            const loanAmount = Math.floor(Math.random() * 100000) + 5000; // 0.5-10.5万
            const creditScore = Math.floor(Math.random() * 300) + 500; // 500-800
            const loanStatus = loanStatuses[Math.floor(Math.random() * loanStatuses.length)];
            const region = regions[Math.floor(Math.random() * regions.length)];
            
            // 随机添加一些缺失值（10%的概率）
            const hasMissing = Math.random() < 0.1;
            let row = [
                id,
                hasMissing && Math.random() < 0.3 ? '' : age,
                hasMissing && Math.random() < 0.3 ? '' : gender,
                hasMissing && Math.random() < 0.3 ? '' : income,
                hasMissing && Math.random() < 0.3 ? '' : education,
                hasMissing && Math.random() < 0.3 ? '' : experience,
                hasMissing && Math.random() < 0.3 ? '' : industry,
                hasMissing && Math.random() < 0.3 ? '' : salary,
                hasMissing && Math.random() < 0.3 ? '' : loanAmount,
                hasMissing && Math.random() < 0.3 ? '' : creditScore,
                hasMissing && Math.random() < 0.3 ? '' : loanStatus,
                hasMissing && Math.random() < 0.3 ? '' : region
            ];
            
            const line = row.join(',') + '\n';
            canContinue = stream.write(line);
            written++;
            
            // 每1000行显示进度
            if (written % 1000 === 0) {
                console.log(`已生成 ${written}/${totalRows} 行`);
            }
        }
        
        if (written < totalRows) {
            stream.once('drain', writeNext);
        } else {
            stream.end(() => {
                console.log(`大数据集生成完成！共 ${written} 行数据`);
                console.log(`文件位置: ${fileName}`);
                
                // 计算文件大小
                const stats = fs.statSync(fileName);
                const fileSize = (stats.size / (1024 * 1024)).toFixed(2);
                console.log(`文件大小: ${fileSize} MB`);
            });
        }
    };
    
    writeNext();
};

// 执行生成
console.log('开始生成大数据集...');
console.log('这可能需要几分钟时间，请耐心等待...');
generateLargeDataset();
