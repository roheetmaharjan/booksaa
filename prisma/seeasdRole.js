import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
    await prisma.role.createMany({
        data:[
            {name: 'ADMIN'},
            {name: 'VENDOR'},
            {name: 'CUSTOMER'},
            {name: 'PROFESSIONAL'}
        ],
        skipDuplicates : true,
    })
}
main()